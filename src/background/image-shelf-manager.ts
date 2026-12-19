import type { ActionExecutionContext } from '../actions/types.js';
import type {
  ContentMessage,
  InPageFrameCaptureResponse,
  OffscreenMessage,
} from '../shared/messages.js';
import {
  isExtensionOwnedBlobUrl,
  isLocalPageOrigin,
  isSafeFetchTarget,
  isSameOriginUrl,
  MAX_INPAGE_BASE64_CHARS,
} from '../shared/security.js';
import {
  deriveJpgFilename,
  derivePngFilename,
  formatBytes,
  getSettings,
  sanitizeImageFilename,
  sanitizePngFilename,
} from '../shared/storage.js';
import type {
  ImageShelfPayload,
  ImageShelfState,
  JobProgressUpdate,
} from '../shared/types.js';
import { acquireOffscreenLease, ensureOffscreenDocument } from './offscreen-manager.js';

interface PendingImageRequest {
  resolve: (res: ImageOffscreenResult) => void;
  timer: ReturnType<typeof setTimeout>;
  releaseLease: () => void;
}

export interface ImageOffscreenResult {
  ok: boolean;
  pngBase64?: string;
  mimeType?: string;
  ext?: 'png' | 'jpg' | 'webp';
  width?: number;
  height?: number;
  bytes?: number;
  originalBytes?: number;
  fingerprint?: string;
  error?: string;
}

const SESSION_SHELF_STACK_KEY = 'extools_shelf_stack_v2';
const LEGACY_SESSION_SHELF_KEY = 'extools_active_shelf_v1';
const MAX_SHELF_ITEMS = 5;
const MAX_SESSION_STORE_BASE64_CHARS = 7_200_000; // Keep safely under chrome.storage.session 10 mb quota
const TAB_COPY_COOLDOWN_MS = 350;

function generateToken(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return `${prefix}_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export class ImageShelfManager {
  private readonly pendingRequests = new Map<string, PendingImageRequest>();
  private readonly tabInFlight = new Set<number>();
  private readonly tabLastTrigger = new Map<number, number>();
  private shelfItems: ImageShelfPayload[] = [];
  private activeToken: string | null = null;
  private hydratedFromSession = false;

  private getStateSnapshot(): ImageShelfState {
    const active =
      this.activeToken && this.shelfItems.some((item) => item.shelfToken === this.activeToken)
        ? this.activeToken
        : this.shelfItems[0]?.shelfToken ?? null;
    this.activeToken = active;
    return {
      items: this.shelfItems.slice(0, MAX_SHELF_ITEMS),
      activeToken: active,
    };
  }

  private async ensureHydrated(): Promise<ImageShelfState> {
    if (this.shelfItems.length > 0) return this.getStateSnapshot();
    if (this.hydratedFromSession) return this.getStateSnapshot();
    this.hydratedFromSession = true;

    try {
      if (chrome.storage?.session) {
        const res = await chrome.storage.session.get([
          SESSION_SHELF_STACK_KEY,
          LEGACY_SESSION_SHELF_KEY,
        ]);
        const stack = res[SESSION_SHELF_STACK_KEY] as ImageShelfState | undefined;
        if (stack && Array.isArray(stack.items) && stack.items.length > 0) {
          this.shelfItems = stack.items
            .filter((item) => item && typeof item.shelfToken === 'string' && Boolean(item.pngBase64))
            .slice(0, MAX_SHELF_ITEMS);
          this.activeToken = stack.activeToken ?? this.shelfItems[0]?.shelfToken ?? null;
        } else {
          const legacy = res[LEGACY_SESSION_SHELF_KEY] as ImageShelfPayload | undefined;
          if (legacy && typeof legacy.shelfToken === 'string' && legacy.pngBase64) {
            this.shelfItems = [legacy];
            this.activeToken = legacy.shelfToken;
          }
        }
      }
    } catch {
      // Ignore session storage errors in restricted contexts
    }
    return this.getStateSnapshot();
  }

  private async persistShelf(): Promise<void> {
    this.hydratedFromSession = true;
    try {
      if (!chrome.storage?.session) return;
      if (this.shelfItems.length === 0) {
        await chrome.storage.session.remove([SESSION_SHELF_STACK_KEY, LEGACY_SESSION_SHELF_KEY]);
        return;
      }

      // Pack newest items within session storage quota
      const storable: ImageShelfPayload[] = [];
      let totalChars = 0;
      for (const item of this.shelfItems.slice(0, MAX_SHELF_ITEMS)) {
        if (totalChars + item.pngBase64.length > MAX_SESSION_STORE_BASE64_CHARS) {
          if (storable.length === 0) {
            // Single oversized PNG: keep live in worker memory without exceeding session quota
            await chrome.storage.session.remove([SESSION_SHELF_STACK_KEY, LEGACY_SESSION_SHELF_KEY]);
            return;
          }
          break;
        }
        storable.push(item);
        totalChars += item.pngBase64.length;
      }

      const activeToken =
        this.activeToken && storable.some((i) => i.shelfToken === this.activeToken)
          ? this.activeToken
          : storable[0]?.shelfToken ?? null;

      await chrome.storage.session.set({
        [SESSION_SHELF_STACK_KEY]: {
          items: storable,
          activeToken,
        } satisfies ImageShelfState,
      });
    } catch {
      // Non-fatal: stack stays live in service worker memory
    }
  }

  private tryAcquireTabSlot(tabId: number): boolean {
    const now = Date.now();
    const last = this.tabLastTrigger.get(tabId) ?? 0;
    if (this.tabInFlight.has(tabId) || now - last < TAB_COPY_COOLDOWN_MS) {
      return false;
    }
    this.tabInFlight.add(tabId);
    this.tabLastTrigger.set(tabId, now);
    return true;
  }

  private releaseTabSlot(tabId: number): void {
    this.tabInFlight.delete(tabId);
  }

  /**
   * Releases per-tab rate-limit tracking when a tab closes to prevent unbounded Map growth.
   */
  handleTabRemoved(tabId: number): void {
    this.tabInFlight.delete(tabId);
    this.tabLastTrigger.delete(tabId);
  }

  private isScriptableUrl(url?: string): boolean {
    if (!url) return false;
    return /^https?:\/\//i.test(url) || /^file:\/\//i.test(url);
  }

  private async sendToFrame(
    tabId: number,
    frameId: number,
    message: ContentMessage,
    allowInject = true
  ): Promise<unknown> {
    try {
      return await chrome.tabs.sendMessage(tabId, message, { frameId });
    } catch {
      if (!allowInject) return null;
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

  private async sendToTopFrame(
    tabId: number,
    message: ContentMessage,
    allowInject = true
  ): Promise<void> {
    await this.sendToFrame(tabId, 0, message, allowInject);
  }

  private notifyToast(tabId: number, update: JobProgressUpdate): void {
    void this.sendToTopFrame(tabId, {
      type: 'JOB_PROGRESS_UPDATE',
      update,
    });
  }

  private async broadcastToAllTabs(message: ContentMessage): Promise<void> {
    try {
      const tabs = await chrome.tabs.query({});
      await Promise.all(
        tabs
          .filter((t) => t.id !== undefined && this.isScriptableUrl(t.url))
          .map((t) => this.sendToTopFrame(t.id!, message, false))
      );
    } catch {
      // Best-effort broadcast
    }
  }

  private async callOffscreenImage(
    requestId: string,
    message: OffscreenMessage,
    timeoutMs = 25000
  ): Promise<ImageOffscreenResult> {
    const releaseLease = acquireOffscreenLease();
    try {
      await ensureOffscreenDocument();
    } catch (err) {
      releaseLease();
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Offscreen init failed',
      };
    }

    return await new Promise<ImageOffscreenResult>((resolve) => {
      const timer = setTimeout(() => {
        this.pendingRequests.delete(requestId);
        releaseLease();
        resolve({ ok: false, error: 'Image operation timed out' });
      }, timeoutMs);

      this.pendingRequests.set(requestId, { resolve, timer, releaseLease });
      chrome.runtime.sendMessage(message).catch((err) => {
        clearTimeout(timer);
        this.pendingRequests.delete(requestId);
        releaseLease();
        resolve({
          ok: false,
          error: err instanceof Error ? err.message : 'Offscreen dispatch failed',
        });
      });
    });
  }

  handleOffscreenImageResult(payload: {
    requestId: string;
    ok: boolean;
    pngBase64?: string;
    mimeType?: string;
    ext?: 'png' | 'jpg' | 'webp';
    width?: number;
    height?: number;
    bytes?: number;
    originalBytes?: number;
    fingerprint?: string;
    error?: string;
  }): void {
    const pending = this.pendingRequests.get(payload.requestId);
    if (!pending) return;
    clearTimeout(pending.timer);
    this.pendingRequests.delete(payload.requestId);
    pending.releaseLease();
    pending.resolve(payload);
  }

  private async downloadBase64File(
    base64Data: string,
    mimeType: string,
    filename: string
  ): Promise<boolean> {
    const releaseLease = acquireOffscreenLease();
    try {
      await ensureOffscreenDocument();
      const requestId = generateToken('dlimg');
      const resp = (await chrome.runtime.sendMessage({
        type: 'OFFSCREEN_CREATE_PNG_BLOB_URL',
        requestId,
        pngBase64: base64Data,
        mimeType,
      } satisfies OffscreenMessage)) as { ok?: boolean; url?: string } | null;

      if (!resp?.ok || !resp.url) {
        releaseLease();
        return false;
      }

      const extOrigin = new URL(chrome.runtime.getURL('')).origin;
      if (!isExtensionOwnedBlobUrl(resp.url, extOrigin)) {
        releaseLease();
        return false;
      }

      const downloadId = await chrome.downloads.download({
        url: resp.url,
        filename,
        saveAs: false,
      });

      const blobUrl = resp.url;
      let cleaned = false;
      let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        if (fallbackTimer !== null) {
          clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
        chrome.downloads.onChanged.removeListener(onChanged);
        void chrome.runtime
          .sendMessage({ type: 'OFFSCREEN_REVOKE_URL', url: blobUrl } satisfies OffscreenMessage)
          .catch(() => {})
          .finally(() => releaseLease());
      };

      const onChanged = (delta: chrome.downloads.DownloadDelta) => {
        if (
          delta.id === downloadId &&
          delta.state &&
          (delta.state.current === 'complete' || delta.state.current === 'interrupted')
        ) {
          cleanup();
        }
      };
      chrome.downloads.onChanged.addListener(onChanged);
      fallbackTimer = setTimeout(cleanup, 60000);

      return true;
    } catch {
      releaseLease();
      return false;
    }
  }

  private async activateGlobalShelf(
    sourceTabId: number,
    res: ImageOffscreenResult,
    filename: string,
    writeToClipboard: boolean
  ): Promise<ImageShelfPayload | null> {
    if (!res.ok || !res.pngBase64 || !res.width || !res.height || !res.bytes) {
      return null;
    }

    await this.ensureHydrated();

    const safeFilename = sanitizePngFilename(filename);

    // Deduplicate: if exact fingerprint is already in stack, promote it to the top
    const existingIdx = res.fingerprint
      ? this.shelfItems.findIndex((item) => item.fingerprint === res.fingerprint)
      : -1;

    let payload: ImageShelfPayload;
    if (existingIdx >= 0) {
      payload = this.shelfItems[existingIdx];
      this.shelfItems.splice(existingIdx, 1);
      this.shelfItems.unshift(payload);
    } else {
      payload = {
        shelfToken: generateToken('shelf'),
        pngBase64: res.pngBase64,
        width: res.width,
        height: res.height,
        bytes: res.bytes,
        filename: safeFilename,
        fingerprint: res.fingerprint,
      };
      this.shelfItems = [payload, ...this.shelfItems].slice(0, MAX_SHELF_ITEMS);
    }

    this.activeToken = payload.shelfToken;
    await this.persistShelf();

    const state = this.getStateSnapshot();
    await this.sendToTopFrame(sourceTabId, {
      type: 'SHOW_IMAGE_SHELF',
      state,
      writeToClipboard,
    });
    return payload;
  }

  /**
   * Returns the active global PNG stack state so newly loaded tabs render it immediately.
   */
  async getActiveShelfState(): Promise<ImageShelfState> {
    return await this.ensureHydrated();
  }

  /**
   * Called on tab activation or navigation so the persistent PNG shelf follows the user between tabs.
   */
  async syncShelfToTab(tabId: number, tabUrl?: string): Promise<void> {
    const state = await this.ensureHydrated();
    if (state.items.length === 0) return;
    if (tabUrl && !this.isScriptableUrl(tabUrl)) return;

    await this.sendToTopFrame(
      tabId,
      {
        type: 'SHOW_IMAGE_SHELF',
        state,
        writeToClipboard: false,
      },
      true
    );
  }

  /**
   * Switches which thumbnail in the stack is active for dragging/downloading.
   */
  async selectShelfItem(shelfToken: string): Promise<void> {
    await this.ensureHydrated();
    if (!this.shelfItems.some((i) => i.shelfToken === shelfToken)) return;
    this.activeToken = shelfToken;
    await this.persistShelf();
    await this.broadcastToAllTabs({
      type: 'SHOW_IMAGE_SHELF',
      state: this.getStateSnapshot(),
      writeToClipboard: false,
    });
  }

  /**
   * Dismisses one item from the stack everywhere; promotes the next item if any remain.
   */
  async dismissShelf(shelfToken: string): Promise<void> {
    await this.ensureHydrated();
    const idx = this.shelfItems.findIndex((i) => i.shelfToken === shelfToken);
    if (idx < 0) return;

    this.shelfItems.splice(idx, 1);
    if (this.activeToken === shelfToken) {
      this.activeToken = this.shelfItems[0]?.shelfToken ?? null;
    }

    await this.persistShelf();

    if (this.shelfItems.length > 0) {
      await this.broadcastToAllTabs({
        type: 'SHOW_IMAGE_SHELF',
        state: this.getStateSnapshot(),
        writeToClipboard: false,
      });
    } else {
      await this.broadcastToAllTabs({
        type: 'HIDE_IMAGE_SHELF',
        shelfToken,
      });
    }
  }

  /**
   * Clears all stacked PNG items across every tab.
   */
  async clearAllShelf(): Promise<void> {
    await this.ensureHydrated();
    this.shelfItems = [];
    this.activeToken = null;
    await this.persistShelf();
    await this.broadcastToAllTabs({ type: 'HIDE_IMAGE_SHELF' });
  }

  /**
   * Triggered by exTools right-click -> "Copy image as png".
   */
  async copyImageAsPngFromContextMenu(ctx: ActionExecutionContext): Promise<void> {
    const tabId = ctx.tab.id;
    const imageUrl = ctx.info.srcUrl;
    if (tabId === undefined || !imageUrl) return;

    const pageUrl = ctx.info.pageUrl ?? ctx.tab.url ?? '';
    const filename = derivePngFilename(imageUrl, pageUrl);

    if (imageUrl.startsWith('data:image/')) {
      const comma = imageUrl.indexOf(',');
      if (comma > 0) {
        const meta = imageUrl.slice(5, comma);
        const mime = meta.split(';')[0] || 'image/png';
        const base64Data = imageUrl.slice(comma + 1);
        await this.handleCopiedImageBase64(tabId, mime, base64Data, filename, true);
        return;
      }
    }

    const allowPrivateNetwork = isLocalPageOrigin(pageUrl);
    if (!isSafeFetchTarget(imageUrl, allowPrivateNetwork)) return;

    const requestId = generateToken('img');
    const res = await this.callOffscreenImage(requestId, {
      type: 'OFFSCREEN_CONVERT_IMAGE_URL',
      requestId,
      imageUrl,
      includeCredentials: isSameOriginUrl(imageUrl, pageUrl),
      allowPrivateNetwork,
      format: 'png',
    });

    await this.activateGlobalShelf(tabId, res, filename, true);
  }

  /**
   * Triggered by right-click -> "Save image as png" or "Save image as jpg".
   */
  async saveImageAsFormatFromContextMenu(
    ctx: ActionExecutionContext,
    format: 'png' | 'jpg'
  ): Promise<void> {
    const tabId = ctx.tab.id;
    const imageUrl = ctx.info.srcUrl;
    if (tabId === undefined || !imageUrl) return;

    const pageUrl = ctx.info.pageUrl ?? ctx.tab.url ?? '';
    const filename =
      format === 'jpg'
        ? deriveJpgFilename(imageUrl, pageUrl)
        : derivePngFilename(imageUrl, pageUrl);
    const toastId = generateToken('imgsave');

    this.notifyToast(tabId, {
      jobId: toastId,
      category: 'image',
      phase: 'encoding',
      percent: 30,
      label: `Converting image to ${format}...`,
      detail: filename,
    });

    let res: ImageOffscreenResult;
    const allowPrivateNetwork = isLocalPageOrigin(pageUrl);
    if (imageUrl.startsWith('data:image/')) {
      const comma = imageUrl.indexOf(',');
      if (comma <= 0) return;
      const mime = imageUrl.slice(5, comma).split(';')[0] || 'image/png';
      const base64Data = imageUrl.slice(comma + 1);
      if (base64Data.length > MAX_INPAGE_BASE64_CHARS) {
        this.notifyToast(tabId, {
          jobId: toastId,
          category: 'image',
          phase: 'error',
          percent: 0,
          label: 'Image is too large',
          error: 'Image exceeds the safe size limit.',
        });
        return;
      }
      const requestId = generateToken('imgfmt');
      res = await this.callOffscreenImage(requestId, {
        type: 'OFFSCREEN_CONVERT_IMAGE_BASE64',
        requestId,
        mimeType: mime,
        base64Data,
        format,
      });
    } else if (isSafeFetchTarget(imageUrl, allowPrivateNetwork)) {
      const requestId = generateToken('imgfmt');
      res = await this.callOffscreenImage(requestId, {
        type: 'OFFSCREEN_CONVERT_IMAGE_URL',
        requestId,
        imageUrl,
        includeCredentials: isSameOriginUrl(imageUrl, pageUrl),
        allowPrivateNetwork,
        format,
      });
    } else {
      this.notifyToast(tabId, {
        jobId: toastId,
        category: 'image',
        phase: 'error',
        percent: 0,
        label: 'Could not save image',
        error: 'Blocked unsafe or private network image url.',
      });
      return;
    }

    if (!res.ok || !res.pngBase64 || !res.bytes) {
      this.notifyToast(tabId, {
        jobId: toastId,
        category: 'image',
        phase: 'error',
        percent: 0,
        label: `Failed to save as ${format}`,
        error: res.error || 'Could not decode image.',
      });
      return;
    }

    const mimeType = res.mimeType || (format === 'jpg' ? 'image/jpeg' : 'image/png');
    const safeFilename = sanitizeImageFilename(filename, format);
    const ok = await this.downloadBase64File(res.pngBase64, mimeType, safeFilename);
    if (!ok) {
      this.notifyToast(tabId, {
        jobId: toastId,
        category: 'image',
        phase: 'error',
        percent: 0,
        label: 'Download failed',
        error: 'Could not save converted image.',
      });
      return;
    }

    this.notifyToast(tabId, {
      jobId: toastId,
      category: 'image',
      phase: 'done',
      percent: 100,
      label: `Saved ${safeFilename}`,
      detail: `${formatBytes(res.bytes)} · ${res.width ?? 0}×${res.height ?? 0}`,
      outputBytes: res.bytes,
      filename: safeFilename,
    });
  }

  /**
   * Triggered by right-click on video -> "Grab video frame as png".
   * Grabs exact paused/current frame locally and opens it in the draggable PNG dock.
   */
  async grabVideoFrameFromContextMenu(ctx: ActionExecutionContext): Promise<void> {
    const tabId = ctx.tab.id;
    if (tabId === undefined) return;
    const frameId = ctx.info.frameId ?? 0;
    const fallbackSrc = ctx.info.srcUrl;
    const pageUrl = ctx.info.pageUrl ?? ctx.tab.url ?? '';
    const toastId = generateToken('vframe');

    const captured = (await this.sendToFrame(
      tabId,
      frameId,
      {
        type: 'CAPTURE_VIDEO_FRAME_IN_PAGE',
        fallbackSrcUrl: fallbackSrc,
      },
      true
    )) as InPageFrameCaptureResponse | null;

    if (captured?.ok && captured.pngBase64) {
      const requestId = generateToken('framepng');
      const res = await this.callOffscreenImage(requestId, {
        type: 'OFFSCREEN_CONVERT_IMAGE_BASE64',
        requestId,
        mimeType: 'image/png',
        base64Data: captured.pngBase64,
        format: 'png',
      });
      const filename =
        captured.suggestedFilename || derivePngFilename(captured.srcUrl ?? fallbackSrc, pageUrl);
      const item = await this.activateGlobalShelf(tabId, res, filename, true);
      if (item) {
        this.notifyToast(tabId, {
          jobId: toastId,
          category: 'frame',
          phase: 'done',
          percent: 100,
          label: 'Grabbed video frame as png',
          detail: `${item.width}×${item.height} · ${formatBytes(item.bytes)} · ready in dock`,
        });
        return;
      }
    }

    // Fallback for cross-origin tainted <video>: fetch & extract exact frame in offscreen document
    const videoUrl = captured?.srcUrl ?? fallbackSrc;
    const allowPrivateNetwork = isLocalPageOrigin(pageUrl);
    if (isSafeFetchTarget(videoUrl, allowPrivateNetwork)) {
      this.notifyToast(tabId, {
        jobId: toastId,
        category: 'frame',
        phase: 'capturing',
        percent: 35,
        label: 'Grabbing video frame...',
        detail: 'Extracting lossless png locally',
      });

      const requestId = generateToken('offframe');
      const res = await this.callOffscreenImage(
        requestId,
        {
          type: 'OFFSCREEN_CAPTURE_VIDEO_FRAME',
          requestId,
          videoUrl,
          includeCredentials: isSameOriginUrl(videoUrl, pageUrl),
          allowPrivateNetwork,
          timeSec: captured?.currentTime ?? 0,
        },
        30000
      );

      if (res.ok && res.pngBase64) {
        const filename =
          captured?.suggestedFilename || derivePngFilename(videoUrl, pageUrl);
        const item = await this.activateGlobalShelf(tabId, res, filename, true);
        if (item) {
          this.notifyToast(tabId, {
            jobId: toastId,
            category: 'frame',
            phase: 'done',
            percent: 100,
            label: 'Grabbed video frame as png',
            detail: `${item.width}×${item.height} · ${formatBytes(item.bytes)} · ready in dock`,
          });
          return;
        }
      }
    }

    this.notifyToast(tabId, {
      jobId: toastId,
      category: 'frame',
      phase: 'error',
      percent: 0,
      label: 'Could not grab video frame',
      error:
        captured?.error ||
        'Video frame is protected or unavailable. Try pausing the video first.',
    });
  }

  /**
   * Triggered when a local image file is dropped onto the floating drop zone.
   *  - 'png': converts to lossless PNG, adds to top-right draggable dock, and auto-downloads.
   *  - 'compress': adaptively compresses under settings.imageShelf.compressCapMb and auto-downloads.
   */
  async handleDroppedImage(
    tabId: number,
    mode: 'png' | 'compress',
    mimeType: string,
    base64Data: string,
    filename: string
  ): Promise<void> {
    if (typeof base64Data !== 'string' || base64Data.length === 0) return;
    if (base64Data.length > MAX_INPAGE_BASE64_CHARS) {
      this.notifyToast(tabId, {
        jobId: generateToken('dropimg'),
        category: 'image',
        phase: 'error',
        percent: 0,
        label: 'Dropped image is too large',
        error: 'Image exceeds the 50 mb safe limit.',
      });
      return;
    }
    if (!this.tryAcquireTabSlot(tabId)) return;

    try {
      const settings = await getSettings();
      const toastId = generateToken('dropimg');
      const capMb = Math.max(1, Math.min(50, Math.round(settings.imageShelf.compressCapMb || 10)));

      this.notifyToast(tabId, {
        jobId: toastId,
        category: 'image',
        phase: 'encoding',
        percent: 35,
        label:
          mode === 'compress'
            ? `Compressing image under ${capMb}mb...`
            : 'Converting image to png...',
        detail: filename,
      });

      const requestId = generateToken('dimg');
      const res =
        mode === 'compress'
          ? await this.callOffscreenImage(requestId, {
              type: 'OFFSCREEN_COMPRESS_IMAGE_BASE64',
              requestId,
              mimeType,
              base64Data,
              maxBytes: capMb * 1024 * 1024,
            })
          : await this.callOffscreenImage(requestId, {
              type: 'OFFSCREEN_CONVERT_IMAGE_BASE64',
              requestId,
              mimeType,
              base64Data,
              format: 'png',
            });

      if (!res.ok || !res.pngBase64 || !res.bytes) {
        this.notifyToast(tabId, {
          jobId: toastId,
          category: 'image',
          phase: 'error',
          percent: 0,
          label: 'Image processing failed',
          error: res.error || 'Could not decode dropped image.',
        });
        return;
      }

      if (mode === 'png') {
        const safeFilename = sanitizePngFilename(filename);
        await this.activateGlobalShelf(tabId, res, safeFilename, false);
        await this.downloadBase64File(res.pngBase64, 'image/png', safeFilename);
        this.notifyToast(tabId, {
          jobId: toastId,
          category: 'image',
          phase: 'done',
          percent: 100,
          label: `Converted ${safeFilename}`,
          detail: `${res.width ?? 0}×${res.height ?? 0} · ${formatBytes(res.bytes)} · saved & added to dock`,
          outputBytes: res.bytes,
          filename: safeFilename,
        });
        return;
      }

      const outExt = res.ext ?? 'jpg';
      const outMime = res.mimeType ?? (outExt === 'webp' ? 'image/webp' : 'image/jpeg');
      const stem = filename.replace(/\.[a-z0-9]{1,6}$/i, '');
      const safeFilename = sanitizeImageFilename(`${stem}_under${capMb}mb`, outExt);
      const saved = await this.downloadBase64File(res.pngBase64, outMime, safeFilename);
      if (!saved) {
        this.notifyToast(tabId, {
          jobId: toastId,
          category: 'image',
          phase: 'error',
          percent: 0,
          label: 'Download failed',
          error: 'Could not save compressed image.',
        });
        return;
      }

      const origNote = res.originalBytes ? `${formatBytes(res.originalBytes)} → ` : '';
      this.notifyToast(tabId, {
        jobId: toastId,
        category: 'image',
        phase: 'done',
        percent: 100,
        label: `Compressed ${safeFilename}`,
        detail: `${origNote}${formatBytes(res.bytes)} · ${res.width ?? 0}×${res.height ?? 0}`,
        outputBytes: res.bytes,
        filename: safeFilename,
      });
    } finally {
      this.releaseTabSlot(tabId);
    }
  }

  /**
   * Triggered when user copies an image via trusted Ctrl/Cmd+C.
   */
  async handleCopiedImageUrl(
    tabId: number,
    pageUrl: string,
    imageUrl: string,
    suggestedFilename?: string
  ): Promise<void> {
    const settings = await getSettings();
    if (!settings.imageShelf.enabled) return;
    const allowPrivateNetwork = isLocalPageOrigin(pageUrl);
    if (!isSafeFetchTarget(imageUrl, allowPrivateNetwork)) return;
    if (!this.tryAcquireTabSlot(tabId)) return;

    try {
      const requestId = generateToken('img');
      const res = await this.callOffscreenImage(requestId, {
        type: 'OFFSCREEN_CONVERT_IMAGE_URL',
        requestId,
        imageUrl,
        includeCredentials: isSameOriginUrl(imageUrl, pageUrl),
        allowPrivateNetwork,
        format: 'png',
      });

      const filename = suggestedFilename || derivePngFilename(imageUrl, pageUrl);
      await this.activateGlobalShelf(tabId, res, filename, false);
    } finally {
      this.releaseTabSlot(tabId);
    }
  }

  /**
   * Triggered when content script extracts image bytes from a trusted copy event or data: URL.
   */
  async handleCopiedImageBase64(
    tabId: number,
    mimeType: string,
    base64Data: string,
    suggestedFilename?: string,
    writeToClipboard = false
  ): Promise<void> {
    if (typeof base64Data !== 'string' || base64Data.length === 0 || base64Data.length > MAX_INPAGE_BASE64_CHARS) {
      return;
    }
    const settings = await getSettings();
    if (!writeToClipboard && !settings.imageShelf.enabled) return;
    if (!writeToClipboard && !this.tryAcquireTabSlot(tabId)) return;

    try {
      const requestId = generateToken('img');
      const res = await this.callOffscreenImage(requestId, {
        type: 'OFFSCREEN_CONVERT_IMAGE_BASE64',
        requestId,
        mimeType,
        base64Data,
        format: 'png',
      });

      const filename = suggestedFilename || `image_${Date.now().toString(36)}.png`;
      await this.activateGlobalShelf(tabId, res, filename, writeToClipboard);
    } finally {
      if (!writeToClipboard) {
        this.releaseTabSlot(tabId);
      }
    }
  }

  /**
   * Triggered by Ctrl+right-click on an image in a webpage.
   * Converts the image locally to lossless PNG, updates the top-right dock when enabled,
   * and returns the PNG payload so the content script can write it directly to clipboard
   * inside the active user gesture.
   */
  async quickCopyImage(
    tabId: number,
    pageUrl: string,
    params: {
      imageUrl?: string;
      mimeType?: string;
      base64Data?: string;
      suggestedFilename?: string;
    }
  ): Promise<{
    ok: boolean;
    pngBase64?: string;
    width?: number;
    height?: number;
    bytes?: number;
    filename?: string;
    error?: string;
  }> {
    if (!this.tryAcquireTabSlot(tabId)) {
      return { ok: false, error: 'Already copying an image in this tab.' };
    }

    try {
      const settings = await getSettings();
      let res: ImageOffscreenResult;
      const filename = sanitizePngFilename(
        params.suggestedFilename ||
          derivePngFilename(params.imageUrl, pageUrl)
      );

      if (typeof params.base64Data === 'string' && params.base64Data.length > 0) {
        if (params.base64Data.length > MAX_INPAGE_BASE64_CHARS) {
          return { ok: false, error: 'Image exceeds the safe size limit.' };
        }
        const requestId = generateToken('qimg');
        res = await this.callOffscreenImage(requestId, {
          type: 'OFFSCREEN_CONVERT_IMAGE_BASE64',
          requestId,
          mimeType: params.mimeType || 'image/png',
          base64Data: params.base64Data,
          format: 'png',
        });
      } else if (params.imageUrl && params.imageUrl.startsWith('data:image/')) {
        const comma = params.imageUrl.indexOf(',');
        if (comma <= 0) {
          return { ok: false, error: 'Malformed image data URL.' };
        }
        const mime = params.imageUrl.slice(5, comma).split(';')[0] || 'image/png';
        const base64Data = params.imageUrl.slice(comma + 1);
        if (base64Data.length > MAX_INPAGE_BASE64_CHARS) {
          return { ok: false, error: 'Image exceeds the safe size limit.' };
        }
        const requestId = generateToken('qimg');
        res = await this.callOffscreenImage(requestId, {
          type: 'OFFSCREEN_CONVERT_IMAGE_BASE64',
          requestId,
          mimeType: mime,
          base64Data,
          format: 'png',
        });
      } else if (params.imageUrl) {
        const allowPrivateNetwork = isLocalPageOrigin(pageUrl);
        if (!isSafeFetchTarget(params.imageUrl, allowPrivateNetwork)) {
          return { ok: false, error: 'Blocked unsafe or private network image url.' };
        }
        const requestId = generateToken('qimg');
        res = await this.callOffscreenImage(requestId, {
          type: 'OFFSCREEN_CONVERT_IMAGE_URL',
          requestId,
          imageUrl: params.imageUrl,
          includeCredentials: isSameOriginUrl(params.imageUrl, pageUrl),
          allowPrivateNetwork,
          format: 'png',
        });
      } else {
        return { ok: false, error: 'No image source available.' };
      }

      if (!res.ok || !res.pngBase64 || !res.bytes) {
        return { ok: false, error: res.error || 'Could not decode image.' };
      }

      if (settings.imageShelf.enabled) {
        await this.activateGlobalShelf(tabId, res, filename, false);
      }

      return {
        ok: true,
        pngBase64: res.pngBase64,
        width: res.width ?? 0,
        height: res.height ?? 0,
        bytes: res.bytes,
        filename,
      };
    } finally {
      this.releaseTabSlot(tabId);
    }
  }

  /**
   * Downloads any PNG item in the global stack matching shelfToken.
   */
  async downloadShelfPng(shelfToken: string): Promise<boolean> {
    await this.ensureHydrated();
    const item = this.shelfItems.find((i) => i.shelfToken === shelfToken);
    if (!item) {
      return false;
    }
    return await this.downloadBase64File(
      item.pngBase64,
      'image/png',
      sanitizePngFilename(item.filename)
    );
  }
}
