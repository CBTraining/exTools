import type { ActionExecutionContext } from '../actions/types.js';
import type {
  ContentMessage,
  InPageCaptureResponse,
  OffscreenMessage,
} from '../shared/messages.js';
import {
  isExtensionOwnedBlobUrl,
  isLocalPageOrigin,
  isSafeFetchTarget,
  isSameOriginUrl,
  MAX_CONCURRENT_GIF_JOBS,
  MAX_PENDING_MODALS,
  MODAL_TOKEN_TTL_MS,
} from '../shared/security.js';
import {
  addRecentJob,
  deriveGifFilename,
  formatBytes,
  sanitizeGifFilename,
  sanitizeGifOptions,
} from '../shared/storage.js';
import type {
  ExtensionSettings,
  GifConversionOptions,
  JobProgressUpdate,
  VideoTargetMetadata,
} from '../shared/types.js';
import { acquireOffscreenLease, ensureOffscreenDocument } from './offscreen-manager.js';

interface ActiveJob {
  jobId: string;
  tabId: number;
  frameId: number;
  options: GifConversionOptions;
  srcUrl?: string;
  pageUrl: string;
  triedInPageFallback: boolean;
  cancelled: boolean;
  releaseLease: () => void;
}

interface PendingModalSession {
  token: string;
  tabId: number;
  frameId: number;
  srcUrl?: string;
  pageUrl: string;
  suggestedFilename: string;
  expiresAt: number;
}

function generateSecureToken(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return `${prefix}_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export class GifJobManager {
  private readonly jobs = new Map<string, ActiveJob>();
  private readonly pendingModals = new Map<string, PendingModalSession>();

  private pruneExpiredModalTokens(): void {
    const now = Date.now();
    for (const [token, session] of this.pendingModals) {
      if (session.expiresAt <= now) {
        this.pendingModals.delete(token);
      }
    }
  }

  private async sendToTab(
    tabId: number,
    frameId: number,
    message: ContentMessage
  ): Promise<unknown> {
    try {
      return await chrome.tabs.sendMessage(tabId, message, { frameId });
    } catch {
      // Content script might not be injected yet (e.g., tab was open before extension reload)
      try {
        await chrome.scripting.executeScript({
          target: { tabId, frameIds: [frameId] },
          files: ['content.js'],
        });
        return await chrome.tabs.sendMessage(tabId, message, { frameId });
      } catch {
        return null;
      }
    }
  }

  private async sendToOffscreen(message: OffscreenMessage): Promise<void> {
    await ensureOffscreenDocument();
    await chrome.runtime.sendMessage(message);
  }

  private notifyTabProgress(tabId: number, frameId: number, update: JobProgressUpdate): void {
    void this.sendToTab(tabId, frameId, {
      type: 'JOB_PROGRESS_UPDATE',
      update,
    });
  }

  private async inspectVideoInTab(
    tabId: number,
    frameId: number,
    fallbackSrcUrl?: string,
    pageUrl?: string
  ): Promise<VideoTargetMetadata> {
    const response = (await this.sendToTab(tabId, frameId, {
      type: 'INSPECT_RIGHT_CLICKED_VIDEO',
      fallbackSrcUrl,
    })) as VideoTargetMetadata | null;

    if (response && response.found) {
      return response;
    }

    return {
      found: Boolean(fallbackSrcUrl),
      srcUrl: fallbackSrcUrl,
      pageUrl: pageUrl ?? '',
      duration: 0,
      width: 640,
      height: 360,
      currentTime: 0,
      isBlob: Boolean(fallbackSrcUrl?.startsWith('blob:')),
      suggestedFilename: deriveGifFilename(fallbackSrcUrl, pageUrl),
    };
  }

  /**
   * Entry point for "Save as GIF" and "Save as GIF (Under 50MB)" context menu clicks.
   */
  async startInstantConversion(
    ctx: ActionExecutionContext,
    mode: 'standard' | 'capped'
  ): Promise<void> {
    const tabId = ctx.tab.id;
    if (tabId === undefined) return;
    const frameId = ctx.info.frameId ?? 0;
    const fallbackSrc = ctx.info.srcUrl;
    const pageUrl = ctx.info.pageUrl ?? ctx.tab.url ?? '';

    await this.startInstantConversionFromTab(
      tabId,
      frameId,
      pageUrl,
      ctx.settings,
      mode,
      fallbackSrc
    );
  }

  /**
   * Shared entry point for instant GIF conversion triggered by either context menu
   * or the Ctrl+right-click quick video prompt.
   */
  async startInstantConversionFromTab(
    tabId: number,
    frameId: number,
    pageUrl: string,
    settings: ExtensionSettings,
    mode: 'standard' | 'capped',
    fallbackSrc?: string
  ): Promise<void> {
    const meta = await this.inspectVideoInTab(tabId, frameId, fallbackSrc, pageUrl);
    const { gifDefaults } = settings;

    const maxDur = gifDefaults.maxDurationSec > 0 ? gifDefaults.maxDurationSec : undefined;
    const duration = meta.duration > 0 ? meta.duration : undefined;

    let endTimeSec: number | undefined;
    if (duration && maxDur && duration > maxDur) {
      endTimeSec = maxDur;
    } else if (!duration && maxDur) {
      endTimeSec = maxDur;
    }

    const capMb = Math.max(1, Math.min(500, Math.round(gifDefaults.sizeCapMb || 50)));
    const filenameBase = meta.suggestedFilename.replace(/\.gif$/i, '');
    const filename =
      mode === 'capped'
        ? sanitizeGifFilename(`${filenameBase}_under${capMb}mb`)
        : sanitizeGifFilename(filenameBase);

    const options = sanitizeGifOptions({
      fps: gifDefaults.fps,
      maxWidth: gifDefaults.maxWidth,
      maxColors: gifDefaults.maxColors,
      dither: gifDefaults.dither,
      startTimeSec: 0,
      endTimeSec,
      maxBytes: mode === 'capped' ? Math.round(capMb * 1024 * 1024) : undefined,
      filename,
    });

    await this.launchJob(tabId, frameId, meta.srcUrl ?? fallbackSrc, pageUrl, options);
  }

  /**
   * Entry point for "Save as GIF (Custom...)" context menu click.
   * Issues a single-use cryptographic token bound to this tab, frame, and inspected video URL.
   */
  async openCustomModal(ctx: ActionExecutionContext): Promise<void> {
    const tabId = ctx.tab.id;
    if (tabId === undefined) return;
    const frameId = ctx.info.frameId ?? 0;
    const fallbackSrc = ctx.info.srcUrl;
    const pageUrl = ctx.info.pageUrl ?? ctx.tab.url ?? '';

    const meta = await this.inspectVideoInTab(tabId, frameId, fallbackSrc, pageUrl);

    this.pruneExpiredModalTokens();
    if (this.pendingModals.size >= MAX_PENDING_MODALS) {
      const oldestKey = this.pendingModals.keys().next().value;
      if (oldestKey) this.pendingModals.delete(oldestKey);
    }
    const modalToken = generateSecureToken('modal');
    this.pendingModals.set(modalToken, {
      token: modalToken,
      tabId,
      frameId,
      srcUrl: meta.srcUrl ?? fallbackSrc,
      pageUrl,
      suggestedFilename: meta.suggestedFilename,
      expiresAt: Date.now() + MODAL_TOKEN_TTL_MS,
    });

    await this.sendToTab(tabId, frameId, {
      type: 'OPEN_CUSTOM_GIF_MODAL',
      modalToken,
      metadata: meta,
      settings: ctx.settings,
    });
  }

  /**
   * Validates and consumes the single-use modalToken issued by `openCustomModal`,
   * ensuring content scripts cannot forge arbitrary conversions without a user context-menu click.
   */
  async startCustomJob(
    tabId: number,
    frameId: number,
    modalToken: string,
    rawOptions: GifConversionOptions
  ): Promise<boolean> {
    this.pruneExpiredModalTokens();

    if (typeof modalToken !== 'string' || !modalToken) {
      return false;
    }

    const session = this.pendingModals.get(modalToken);
    if (
      !session ||
      session.tabId !== tabId ||
      session.frameId !== frameId ||
      session.expiresAt <= Date.now()
    ) {
      return false;
    }

    // Consume single-use token immediately
    this.pendingModals.delete(modalToken);

    const sanitizedOptions = sanitizeGifOptions(rawOptions, session.suggestedFilename);
    await this.launchJob(
      tabId,
      frameId,
      session.srcUrl,
      session.pageUrl,
      sanitizedOptions
    );
    return true;
  }

  /**
   * Handles a chunked local video file dropped onto the exTools drop zone.
   * Preserves original dimensions (maxWidth: 0), enforces a strict 50mb max size,
   * converts locally with GPU/Web Workers, and auto-downloads the resulting gif.
   */
  handleDroppedVideoPort(port: chrome.runtime.Port): void {
    const tabId = port.sender?.tab?.id;
    const frameId = port.sender?.frameId ?? 0;
    if (tabId === undefined) {
      port.disconnect();
      return;
    }

    let activeJob: ActiveJob | null = null;
    let totalBytes = 0;
    let receivedBytes = 0;
    let forwardChain: Promise<void> = Promise.resolve();
    let ended = false;

    const failStream = (msg: string) => {
      if (activeJob) {
        this.failJob(activeJob.jobId, msg);
        activeJob = null;
      }
      try {
        port.disconnect();
      } catch {
        // Ignore already disconnected
      }
    };

    port.onMessage.addListener((raw: import('../shared/messages.js').DropVideoPortMessage) => {
      if (!raw || typeof raw !== 'object') return;

      if (raw.type === 'DROP_VIDEO_START') {
        if (activeJob) return;
        if (this.jobs.size >= MAX_CONCURRENT_GIF_JOBS) {
          this.notifyTabProgress(tabId, frameId, {
            jobId: generateSecureToken('busy'),
            phase: 'error',
            percent: 0,
            label: 'Conversion queue is full',
            error: `Wait for an active gif conversion to finish (max ${MAX_CONCURRENT_GIF_JOBS} at once).`,
          });
          port.disconnect();
          return;
        }
        const declared = Number(raw.totalBytes);
        if (!Number.isFinite(declared) || declared <= 0 || declared > 300 * 1024 * 1024) {
          port.disconnect();
          return;
        }
        totalBytes = declared;

        const jobId = generateSecureToken('job');
        const safeFilename = sanitizeGifFilename(
          raw.filename.replace(/\.[a-z0-9]{1,6}$/i, ''),
          'dropped_video'
        );

        const options: GifConversionOptions = {
          fps: 15,
          maxWidth: 0, // Original dimensions (adaptive optimizer only scales down if needed for <50mb)
          maxColors: 256,
          dither: true,
          startTimeSec: 0,
          endTimeSec: undefined, // Full dropped video
          maxBytes: 50 * 1024 * 1024, // Strict 50mb ceiling
          filename: safeFilename,
        };

        const job: ActiveJob = {
          jobId,
          tabId,
          frameId,
          options,
          pageUrl: port.sender?.url ?? '',
          triedInPageFallback: true,
          cancelled: false,
          releaseLease: acquireOffscreenLease(),
        };
        activeJob = job;
        this.jobs.set(jobId, job);

        this.notifyTabProgress(tabId, frameId, {
          jobId,
          phase: 'fetching',
          percent: 3,
          label: 'Reading dropped video...',
          detail: `${safeFilename} · original size · under 50mb`,
        });

        forwardChain = forwardChain.then(async () => {
          if (job.cancelled) return;
          await this.sendToOffscreen({
            type: 'OFFSCREEN_STREAM_VIDEO_START',
            jobId,
            mimeType: raw.mimeType || 'video/mp4',
            totalBytes,
            options,
          });
        }).catch((err) => {
          failStream(err instanceof Error ? err.message : 'Failed to initialize converter');
        });
        return;
      }

      if (raw.type === 'DROP_VIDEO_CHUNK') {
        const job = activeJob;
        if (!job || job.cancelled || ended) return;
        const approxChunkBytes = Math.floor((raw.base64Chunk.length * 3) / 4);
        receivedBytes += approxChunkBytes;
        if (receivedBytes > 305 * 1024 * 1024) {
          failStream('Dropped video exceeds 300 mb limit.');
          return;
        }

        const pct = Math.min(9, Math.max(3, Math.round(3 + (receivedBytes / Math.max(1, totalBytes)) * 6)));
        this.notifyTabProgress(tabId, frameId, {
          jobId: job.jobId,
          phase: 'fetching',
          percent: pct,
          label: 'Loading dropped video...',
          detail: `${formatBytes(Math.min(receivedBytes, totalBytes))} / ${formatBytes(totalBytes)}`,
        });

        forwardChain = forwardChain.then(async () => {
          if (job.cancelled) return;
          await this.sendToOffscreen({
            type: 'OFFSCREEN_STREAM_VIDEO_CHUNK',
            jobId: job.jobId,
            base64Chunk: raw.base64Chunk,
          });
        }).catch((err) => {
          failStream(err instanceof Error ? err.message : 'Failed while transferring video');
        });
        return;
      }

      if (raw.type === 'DROP_VIDEO_END') {
        const job = activeJob;
        if (!job || job.cancelled || ended) return;
        ended = true;
        forwardChain = forwardChain.then(async () => {
          if (job.cancelled) return;
          await this.sendToOffscreen({
            type: 'OFFSCREEN_STREAM_VIDEO_END',
            jobId: job.jobId,
          });
        }).catch((err) => {
          failStream(err instanceof Error ? err.message : 'Failed to start gif conversion');
        });
      }
    });

    port.onDisconnect.addListener(() => {
      if (activeJob && !ended && !activeJob.cancelled) {
        this.cancelJob(activeJob.jobId, tabId);
      }
    });
  }

  private async launchJob(
    tabId: number,
    frameId: number,
    srcUrl: string | undefined,
    pageUrl: string,
    options: GifConversionOptions
  ): Promise<void> {
    if (this.jobs.size >= MAX_CONCURRENT_GIF_JOBS) {
      this.notifyTabProgress(tabId, frameId, {
        jobId: generateSecureToken('busy'),
        phase: 'error',
        percent: 0,
        label: 'Conversion queue is full',
        error: `Wait for an active gif conversion to finish (max ${MAX_CONCURRENT_GIF_JOBS} at once).`,
      });
      return;
    }

    const jobId = generateSecureToken('job');
    const job: ActiveJob = {
      jobId,
      tabId,
      frameId,
      options,
      srcUrl,
      pageUrl,
      triedInPageFallback: false,
      cancelled: false,
      releaseLease: acquireOffscreenLease(),
    };
    this.jobs.set(jobId, job);

    const capLabel = options.maxBytes
      ? ` (under ${formatBytes(options.maxBytes)})`
      : '';

    this.notifyTabProgress(tabId, frameId, {
      jobId,
      phase: 'starting',
      percent: 2,
      label: `Preparing gif conversion${capLabel}...`,
      detail: options.filename,
    });

    const allowPrivateNetwork = isLocalPageOrigin(pageUrl);
    if (isSafeFetchTarget(srcUrl, allowPrivateNetwork)) {
      try {
        // Only send ambient cookies when the video URL is strictly same-origin with the tab
        const includeCredentials = isSameOriginUrl(srcUrl, pageUrl);
        await this.sendToOffscreen({
          type: 'OFFSCREEN_CONVERT_VIDEO_URL',
          jobId,
          videoUrl: srcUrl,
          includeCredentials,
          allowPrivateNetwork,
          options,
        });
        return;
      } catch (err) {
        console.warn('[exTools] Direct offscreen dispatch failed:', err);
      }
    }

    await this.runInPageCaptureFallback(job);
  }

  private async runInPageCaptureFallback(job: ActiveJob): Promise<void> {
    if (job.cancelled) return;
    job.triedInPageFallback = true;

    this.notifyTabProgress(job.tabId, job.frameId, {
      jobId: job.jobId,
      phase: 'capturing',
      percent: 6,
      label: 'Capturing video stream from page...',
      detail: 'Capturing stream video',
    });

    const captureResp = (await this.sendToTab(job.tabId, job.frameId, {
      type: 'CAPTURE_VIDEO_IN_PAGE',
      jobId: job.jobId,
      options: job.options,
      fallbackSrcUrl: job.srcUrl,
    })) as InPageCaptureResponse | null;

    if (job.cancelled) return;

    if (!captureResp || !captureResp.ok || !captureResp.base64Data) {
      const errorMsg =
        captureResp?.error ||
        'Could not access this video. It may be protected or blocked by the site.';
      this.failJob(job.jobId, errorMsg);
      return;
    }

    try {
      await this.sendToOffscreen({
        type: 'OFFSCREEN_CONVERT_VIDEO_BASE64',
        jobId: job.jobId,
        mimeType: captureResp.mimeType || 'video/webm',
        base64Data: captureResp.base64Data,
        options: job.options,
      });
    } catch (err) {
      this.failJob(
        job.jobId,
        err instanceof Error ? err.message : 'Failed to start gif encoder'
      );
    }
  }

  handleOffscreenProgress(update: JobProgressUpdate): void {
    const job = this.jobs.get(update.jobId);
    if (!job) return;
    if (job.cancelled && update.phase !== 'cancelled') return;

    this.notifyTabProgress(job.tabId, job.frameId, update);
    if (update.phase === 'cancelled') {
      job.releaseLease();
      this.jobs.delete(job.jobId);
    }
  }

  async handleOffscreenComplete(payload: {
    jobId: string;
    downloadUrl: string;
    filename: string;
    bytes: number;
    width: number;
    height: number;
    fps: number;
    frames: number;
    cappedToMb?: number;
  }): Promise<void> {
    const job = this.jobs.get(payload.jobId);
    if (!job || job.cancelled) {
      if (isExtensionOwnedBlobUrl(payload.downloadUrl, new URL(chrome.runtime.getURL('')).origin)) {
        void this.sendToOffscreen({
          type: 'OFFSCREEN_REVOKE_URL',
          url: payload.downloadUrl,
        }).catch(() => {});
      }
      job?.releaseLease();
      this.jobs.delete(payload.jobId);
      return;
    }

    const extensionOrigin = new URL(chrome.runtime.getURL('')).origin;
    if (!isExtensionOwnedBlobUrl(payload.downloadUrl, extensionOrigin)) {
      this.failJob(job.jobId, 'Blocked invalid download URL.');
      return;
    }

    const safeFilename = sanitizeGifFilename(job.options.filename);

    this.notifyTabProgress(job.tabId, job.frameId, {
      jobId: job.jobId,
      phase: 'saving',
      percent: 98,
      label: 'Saving gif...',
      detail: `${formatBytes(payload.bytes)} · ${payload.width}×${payload.height}`,
    });

    let leaseHandedToDownload = false;
    try {
      const downloadId = await chrome.downloads.download({
        url: payload.downloadUrl,
        filename: safeFilename,
        saveAs: false,
      });

      leaseHandedToDownload = true;
      let cleaned = false;
      let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
      const revokeLater = () => {
        if (cleaned) return;
        cleaned = true;
        if (fallbackTimer !== null) {
          clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
        chrome.downloads.onChanged.removeListener(onChanged);
        void this.sendToOffscreen({
          type: 'OFFSCREEN_REVOKE_URL',
          url: payload.downloadUrl,
        })
          .catch(() => {})
          .finally(() => job.releaseLease());
      };

      const onChanged = (delta: chrome.downloads.DownloadDelta) => {
        if (
          delta.id === downloadId &&
          delta.state &&
          (delta.state.current === 'complete' || delta.state.current === 'interrupted')
        ) {
          revokeLater();
        }
      };
      chrome.downloads.onChanged.addListener(onChanged);
      fallbackTimer = setTimeout(revokeLater, 60000);

      await addRecentJob({
        id: payload.jobId,
        filename: safeFilename,
        bytes: payload.bytes,
        width: payload.width,
        height: payload.height,
        fps: payload.fps,
        frames: payload.frames,
        cappedToMb: payload.cappedToMb,
        createdAt: Date.now(),
      });

      const capBadge = payload.cappedToMb ? ` · <${payload.cappedToMb}mb` : '';
      this.notifyTabProgress(job.tabId, job.frameId, {
        jobId: job.jobId,
        phase: 'done',
        percent: 100,
        label: `Saved ${safeFilename}`,
        detail: `${formatBytes(payload.bytes)} · ${payload.width}×${payload.height} · ${payload.fps} fps${capBadge}`,
        outputBytes: payload.bytes,
        filename: safeFilename,
      });
    } catch (err) {
      this.failJob(
        job.jobId,
        err instanceof Error ? err.message : 'Download failed'
      );
    } finally {
      if (!leaseHandedToDownload) {
        job.releaseLease();
      }
      this.jobs.delete(job.jobId);
    }
  }

  async handleOffscreenError(jobId: string, error: string): Promise<void> {
    const job = this.jobs.get(jobId);
    if (!job || job.cancelled) return;

    if (!job.triedInPageFallback) {
      await this.runInPageCaptureFallback(job);
      return;
    }

    this.failJob(jobId, error);
  }

  private failJob(jobId: string, error: string): void {
    const job = this.jobs.get(jobId);
    if (!job) return;
    this.notifyTabProgress(job.tabId, job.frameId, {
      jobId,
      phase: 'error',
      percent: 0,
      label: 'Gif conversion failed',
      error,
    });
    job.releaseLease();
    this.jobs.delete(jobId);
  }

  /**
   * Cancels active jobs and clears pending modal tokens when a tab closes.
   */
  handleTabRemoved(tabId: number): void {
    for (const [token, session] of this.pendingModals) {
      if (session.tabId === tabId) {
        this.pendingModals.delete(token);
      }
    }
    for (const [jobId, job] of this.jobs) {
      if (job.tabId === tabId) {
        this.cancelJob(jobId, tabId);
      }
    }
  }

  /**
   * Cancels a job only when requested by the same tab that owns the job.
   */
  cancelJob(jobId: string, requestingTabId?: number): boolean {
    const job = this.jobs.get(jobId);
    if (!job) return false;
    if (requestingTabId !== undefined && job.tabId !== requestingTabId) {
      return false;
    }
    job.cancelled = true;

    void this.sendToTab(job.tabId, job.frameId, {
      type: 'CANCEL_IN_PAGE_CAPTURE',
      jobId,
    });

    void this.sendToOffscreen({
      type: 'OFFSCREEN_CANCEL_JOB',
      jobId,
    }).catch(() => {});

    this.notifyTabProgress(job.tabId, job.frameId, {
      jobId,
      phase: 'cancelled',
      percent: 0,
      label: 'Conversion cancelled',
    });
    job.releaseLease();
    this.jobs.delete(jobId);
    return true;
  }
}

export type { ExtensionSettings };
