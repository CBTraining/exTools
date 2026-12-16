import type { ActionExecutionContext } from '../actions/types.js';
import type { ContentMessage, OffscreenMessage } from '../shared/messages.js';
import {
  isExtensionOwnedBlobUrl,
  isSafeHttpUrl,
  isSameOriginUrl,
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

const SESSION_SHELF_KEY = 'extools_active_shelf_v1';
const MAX_SESSION_STORE_BASE64_CHARS = 7_500_000; // Keep well under chrome.storage.session 10 mb quota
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
  private currentShelf: ImageShelfPayload | null = null;
  private hydratedFromSession = false;
  private lastClipboardFingerprint: string | null = null;

  private async ensureHydrated(): Promise<ImageShelfPayload | null> {
    if (this.currentShelf) return this.currentShelf;
    if (this.hydratedFromSession) return null;
    this.hydratedFromSession = true;

    try {
      if (chrome.storage?.session) {
        const res = await chrome.storage.session.get(SESSION_SHELF_KEY);
        const stored = res[SESSION_SHELF_KEY] as ImageShelfPayload | undefined;
        if (stored && typeof stored.shelfToken === 'string' && stored.pngBase64) {
          this.currentShelf = stored;
        }
      }
    } catch {
      // Ignore session storage errors in restricted contexts
    }
    return this.currentShelf;
  }

  private async persistShelf(payload: ImageShelfPayload | null): Promise<void> {
    this.currentShelf = payload;
    this.hydratedFromSession = true;
    try {
      if (!chrome.storage?.session) return;
      if (payload && payload.pngBase64.length <= MAX_SESSION_STORE_BASE64_CHARS) {
        await chrome.storage.session.set({ [SESSION_SHELF_KEY]: payload });
      } else {
        await chrome.storage.session.remove(SESSION_SHELF_KEY);
      }
    } catch {
      // Non-fatal: shelf still stays live in service worker memory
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

  private isScriptableUrl(url?: string): boolean {
    if (!url) return false;
    return /^https?:\/\//i.test(url) || /^file:\/\//i.test(url);
  }

  private async sendToTopFrame(
    tabId: number,
    message: ContentMessage,
    allowInject = true
  ): Promise<void> {
    try {
      await chrome.tabs.sendMessage(tabId, message, { frameId: 0 });
    } catch {
      if (!allowInject) return;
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

  private async activateGlobalShelf(
    sourceTabId: number,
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

    const safeFilename = sanitizePngFilename(filename);
    const shelfToken = generateToken('shelf');

    const payload: ImageShelfPayload = {
      shelfToken,
      pngBase64: res.pngBase64,
      width: res.width,
      height: res.height,
      bytes: res.bytes,
      filename: safeFilename,
    };

    await this.persistShelf(payload);

    await this.sendToTopFrame(sourceTabId, {
      type: 'SHOW_IMAGE_SHELF',
      payload,
      writeToClipboard,
    });
  }

  /**
   * Returns the active global PNG shelf so newly loaded tabs render it immediately.
   */
  async getActiveShelf(): Promise<ImageShelfPayload | null> {
    return await this.ensureHydrated();
  }

  /**
   * Called on tab activation or navigation so the persistent PNG shelf follows the user between tabs.
   */
  async syncShelfToTab(tabId: number, tabUrl?: string): Promise<void> {
    const shelf = await this.ensureHydrated();
    if (!shelf) return;
    if (tabUrl && !this.isScriptableUrl(tabUrl)) return;

    await this.sendToTopFrame(
      tabId,
      {
        type: 'SHOW_IMAGE_SHELF',
        payload: shelf,
        writeToClipboard: false,
      },
      true
    );
  }

  /**
   * Dismisses the global PNG shelf everywhere when the user clicks × or swipes it away.
   */
  async dismissShelf(shelfToken: string): Promise<void> {
    const current = await this.ensureHydrated();
    if (!current || current.shelfToken !== shelfToken) {
      return;
    }

    await this.persistShelf(null);

    try {
      const tabs = await chrome.tabs.query({});
      await Promise.all(
        tabs
          .filter((t) => t.id !== undefined && this.isScriptableUrl(t.url))
          .map((t) =>
            this.sendToTopFrame(
              t.id!,
              { type: 'HIDE_IMAGE_SHELF', shelfToken },
              false
            )
          )
      );
    } catch {
      // Best-effort broadcast
    }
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

    if (!isSafeHttpUrl(imageUrl)) return;

    const requestId = generateToken('img');
    const res = await this.callOffscreenImage(requestId, {
      type: 'OFFSCREEN_CONVERT_IMAGE_URL',
      requestId,
      imageUrl,
      includeCredentials: isSameOriginUrl(imageUrl, pageUrl),
    });

    await this.activateGlobalShelf(tabId, res, filename, true);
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
      await this.activateGlobalShelf(tabId, res, filename, writeToClipboard);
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
      await this.activateGlobalShelf(tabId, res, filename, false);
      return true;
    } finally {
      this.releaseTabSlot(tabId);
    }
  }

  /**
   * Downloads the active global PNG shelf cleanly from any tab presenting the valid shelfToken.
   */
  async downloadShelfPng(shelfToken: string): Promise<boolean> {
    const shelf = await this.ensureHydrated();
    if (!shelf || shelf.shelfToken !== shelfToken) {
      return false;
    }

    const releaseLease = acquireOffscreenLease();
    try {
      await ensureOffscreenDocument();
      const requestId = generateToken('dlpng');
      const resp = (await chrome.runtime.sendMessage({
        type: 'OFFSCREEN_CREATE_PNG_BLOB_URL',
        requestId,
        pngBase64: shelf.pngBase64,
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
        filename: sanitizePngFilename(shelf.filename),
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
