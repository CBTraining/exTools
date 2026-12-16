import type { ActionExecutionContext } from '../actions/types.js';
import type { ContentMessage, OffscreenMessage } from '../shared/messages.js';
import {
  isExtensionOwnedBlobUrl,
  isSafeHttpUrl,
  isSameOriginUrl,
  SHELF_TOKEN_TTL_MS,
} from '../shared/security.js';
import { derivePngFilename, getSettings, sanitizePngFilename } from '../shared/storage.js';
import type { ImageShelfPayload } from '../shared/types.js';
import { acquireOffscreenLease, ensureOffscreenDocument } from './offscreen-manager.js';

interface PendingImageRequest {
  resolve: (res: ImageOffscreenResult) => void;
  timer: ReturnType<typeof setTimeout>;
  releaseLease: () => void;
}

interface ImageOffscreenResult {
  ok: boolean;
  pngBase64?: string;
  width?: number;
  height?: number;
  bytes?: number;
  fingerprint?: string;
  error?: string;
}

interface ShelfRecord {
  token: string;
  tabId: number;
  pngBase64: string;
  filename: string;
  expiresAt: number;
}

const MAX_ACTIVE_SHELVES = 8;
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
  private readonly activeShelves = new Map<string, ShelfRecord>();
  private readonly tabInFlight = new Set<number>();
  private readonly tabLastTrigger = new Map<number, number>();
  private lastClipboardFingerprint: string | null = null;

  private pruneExpiredShelves(): void {
    const now = Date.now();
    for (const [token, rec] of this.activeShelves) {
      if (rec.expiresAt <= now) {
        this.activeShelves.delete(token);
      }
    }
    // Enforce hard global cap to keep memory bounded
    while (this.activeShelves.size > MAX_ACTIVE_SHELVES) {
      const oldestKey = this.activeShelves.keys().next().value;
      if (!oldestKey) break;
      this.activeShelves.delete(oldestKey);
    }
  }

  private evictShelvesForTab(tabId: number): void {
    for (const [token, rec] of this.activeShelves) {
      if (rec.tabId === tabId) {
        this.activeShelves.delete(token);
      }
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

  private async sendToTopFrame(tabId: number, message: ContentMessage): Promise<void> {
    try {
      await chrome.tabs.sendMessage(tabId, message, { frameId: 0 });
    } catch {
      try {
        await chrome.scripting.executeScript({
          target: { tabId, frameIds: [0] },
          files: ['content.js'],
        });
        await chrome.tabs.sendMessage(tabId, message, { frameId: 0 });
      } catch {
        // Tab may not allow scripting (e.g., chrome:// pages)
      }
    }
  }

  private async callOffscreenImage(
    requestId: string,
    message: OffscreenMessage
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
        resolve({ ok: false, error: 'Image conversion timed out' });
      }, 20000);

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
    width?: number;
    height?: number;
    bytes?: number;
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

  private async showShelfOnTab(
    tabId: number,
    res: ImageOffscreenResult,
    filename: string,
    writeToClipboard: boolean
  ): Promise<void> {
    if (!res.ok || !res.pngBase64 || !res.width || !res.height || !res.bytes) {
      return;
    }

    if (res.fingerprint) {
      this.lastClipboardFingerprint = res.fingerprint;
    }

    // Only keep 1 active shelf per tab in RAM
    this.evictShelvesForTab(tabId);
    this.pruneExpiredShelves();

    const safeFilename = sanitizePngFilename(filename);
    const shelfToken = generateToken('shelf');

    this.activeShelves.set(shelfToken, {
      token: shelfToken,
      tabId,
      pngBase64: res.pngBase64,
      filename: safeFilename,
      expiresAt: Date.now() + SHELF_TOKEN_TTL_MS,
    });

    const payload: ImageShelfPayload = {
      shelfToken,
      pngBase64: res.pngBase64,
      width: res.width,
      height: res.height,
      bytes: res.bytes,
      filename: safeFilename,
    };

    await this.sendToTopFrame(tabId, {
      type: 'SHOW_IMAGE_SHELF',
      payload,
      writeToClipboard,
    });
  }

  dismissShelf(tabId: number, shelfToken: string): void {
    const rec = this.activeShelves.get(shelfToken);
    if (rec && rec.tabId === tabId) {
      this.activeShelves.delete(shelfToken);
    }
  }

  /**
   * Triggered by ContextCraft right-click -> "Copy image as png".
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

    if (!isSafeHttpUrl(imageUrl)) return;

    const requestId = generateToken('img');
    const res = await this.callOffscreenImage(requestId, {
      type: 'OFFSCREEN_CONVERT_IMAGE_URL',
      requestId,
      imageUrl,
      includeCredentials: isSameOriginUrl(imageUrl, pageUrl),
    });

    await this.showShelfOnTab(tabId, res, filename, true);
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
    if (!isSafeHttpUrl(imageUrl)) return;
    if (!this.tryAcquireTabSlot(tabId)) return;

    try {
      const requestId = generateToken('img');
      const res = await this.callOffscreenImage(requestId, {
        type: 'OFFSCREEN_CONVERT_IMAGE_URL',
        requestId,
        imageUrl,
        includeCredentials: isSameOriginUrl(imageUrl, pageUrl),
      });

      const filename = suggestedFilename || derivePngFilename(imageUrl, pageUrl);
      await this.showShelfOnTab(tabId, res, filename, false);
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
      });

      const filename = suggestedFilename || `image_${Date.now().toString(36)}.png`;
      await this.showShelfOnTab(tabId, res, filename, writeToClipboard);
    } finally {
      if (!writeToClipboard) {
        this.releaseTabSlot(tabId);
      }
    }
  }

  /**
   * Called shortly after a trusted right-click on an <img> to detect Chrome's native "Copy image".
   */
  async checkClipboardForCopiedImage(
    tabId: number,
    suggestedFilename?: string
  ): Promise<boolean> {
    const settings = await getSettings();
    if (!settings.imageShelf.enabled || !settings.imageShelf.autoDetectNativeCopy) {
      return false;
    }
    if (!this.tryAcquireTabSlot(tabId)) return false;

    try {
      const requestId = generateToken('clip');
      const res = await this.callOffscreenImage(requestId, {
        type: 'OFFSCREEN_READ_CLIPBOARD_IMAGE',
        requestId,
      });

      if (!res.ok || !res.fingerprint) {
        return false;
      }

      if (res.fingerprint === this.lastClipboardFingerprint) {
        return false;
      }

      const filename = suggestedFilename || `copied_${Date.now().toString(36)}.png`;
      await this.showShelfOnTab(tabId, res, filename, false);
      return true;
    } finally {
      this.releaseTabSlot(tabId);
    }
  }

  /**
   * Downloads the shelf's pre-converted PNG cleanly via a tab-bound shelfToken.
   */
  async downloadShelfPng(tabId: number, shelfToken: string): Promise<boolean> {
    this.pruneExpiredShelves();
    const record = this.activeShelves.get(shelfToken);
    if (!record || record.tabId !== tabId || record.expiresAt <= Date.now()) {
      return false;
    }

    const releaseLease = acquireOffscreenLease();
    try {
      await ensureOffscreenDocument();
      const requestId = generateToken('dlpng');
      const resp = (await chrome.runtime.sendMessage({
        type: 'OFFSCREEN_CREATE_PNG_BLOB_URL',
        requestId,
        pngBase64: record.pngBase64,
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
        filename: sanitizePngFilename(record.filename),
        saveAs: false,
      });

      const blobUrl = resp.url;
      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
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
          chrome.downloads.onChanged.removeListener(onChanged);
          cleanup();
        }
      };
      chrome.downloads.onChanged.addListener(onChanged);
      setTimeout(() => {
        chrome.downloads.onChanged.removeListener(onChanged);
        cleanup();
      }, 60000);

      return true;
    } catch {
      releaseLease();
      return false;
    }
  }
}
