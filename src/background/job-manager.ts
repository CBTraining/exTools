import type { ActionExecutionContext } from '../actions/types.js';
import type {
  ContentMessage,
  InPageCaptureResponse,
  OffscreenMessage,
} from '../shared/messages.js';
import {
  isExtensionOwnedBlobUrl,
  isSafeHttpVideoUrl,
  isSameOriginUrl,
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

    const meta = await this.inspectVideoInTab(tabId, frameId, fallbackSrc, pageUrl);
    const { gifDefaults } = ctx.settings;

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

  private async launchJob(
    tabId: number,
    frameId: number,
    srcUrl: string | undefined,
    pageUrl: string,
    options: GifConversionOptions
  ): Promise<void> {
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

    if (isSafeHttpVideoUrl(srcUrl)) {
      try {
        // Only send ambient cookies when the video URL is strictly same-origin with the tab
        const includeCredentials = isSameOriginUrl(srcUrl, pageUrl);
        await this.sendToOffscreen({
          type: 'OFFSCREEN_CONVERT_VIDEO_URL',
          jobId,
          videoUrl: srcUrl,
          includeCredentials,
          options,
        });
        return;
      } catch (err) {
        console.warn('[ContextCraft] Direct offscreen dispatch failed:', err);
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
      detail: 'Handling blob / MediaSource video',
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
        'Could not access this video. It may be DRM-protected or blocked by the site.';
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
        err instanceof Error ? err.message : 'Failed to start GIF encoder'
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
      const revokeLater = () => {
        if (cleaned) return;
        cleaned = true;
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
          chrome.downloads.onChanged.removeListener(onChanged);
          revokeLater();
        }
      };
      chrome.downloads.onChanged.addListener(onChanged);
      setTimeout(() => {
        chrome.downloads.onChanged.removeListener(onChanged);
        revokeLater();
      }, 60000);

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
