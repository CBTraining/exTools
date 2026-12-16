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
import { ensureOffscreenDocument } from './offscreen-manager.js';

interface PendingImageRequest {
  resolve: (res: ImageOffscreenResult) => void;
  timer: ReturnType<typeof setTimeout>;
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
  private lastClipboardFingerprint: string | null = null;

  private pruneExpiredShelves(): void {
    const now = Date.now();
    for (const [token, rec] of this.activeShelves) {
      if (rec.expiresAt <= now) {
        this.activeShelves.delete(token);
      }
    }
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
    await ensureOffscreenDocument();

    return await new Promise<ImageOffscreenResult>((resolve) => {
      const timer = setTimeout(() => {
        this.pendingRequests.delete(requestId);
        resolve({ ok: false, error: 'Image conversion timed out' });
      }, 20000);

      this.pendingRequests.set(requestId, { resolve, timer });
      chrome.runtime.sendMessage(message).catch((err) => {
        clearTimeout(timer);
        this.pendingRequests.delete(requestId);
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
   * Triggered when user copies an image via Ctrl/Cmd+C (URL resolved from selection/target).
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

    const requestId = generateToken('img');
    const res = await this.callOffscreenImage(requestId, {
      type: 'OFFSCREEN_CONVERT_IMAGE_URL',
      requestId,
      imageUrl,
      includeCredentials: isSameOriginUrl(imageUrl, pageUrl),
    });

    const filename = suggestedFilename || derivePngFilename(imageUrl, pageUrl);
    await this.showShelfOnTab(tabId, res, filename, false);
  }

  /**
   * Triggered when content script directly extracts image bytes from a copy event or data: URL.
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

    const requestId = generateToken('img');
    const res = await this.callOffscreenImage(requestId, {
      type: 'OFFSCREEN_CONVERT_IMAGE_BASE64',
      requestId,
      mimeType,
      base64Data,
    });

    const filename = suggestedFilename || `image_${Date.now().toString(36)}.png`;
    await this.showShelfOnTab(tabId, res, filename, writeToClipboard);
  }

  /**
   * Called shortly after a user right-clicks an <img> to detect Chrome's native "Copy image".
   * Only shows the shelf if a NEW image fingerprint landed in the clipboard.
   */
  async checkClipboardForCopiedImage(
    tabId: number,
    suggestedFilename?: string
  ): Promise<boolean> {
    const settings = await getSettings();
    if (!settings.imageShelf.enabled || !settings.imageShelf.autoDetectNativeCopy) {
      return false;
    }

    const requestId = generateToken('clip');
    const res = await this.callOffscreenImage(requestId, {
      type: 'OFFSCREEN_READ_CLIPBOARD_IMAGE',
      requestId,
    });

    if (!res.ok || !res.fingerprint) {
      return false;
    }

    // Only pop up if this is genuinely a newly copied image
    if (res.fingerprint === this.lastClipboardFingerprint) {
      return false;
    }

    const filename = suggestedFilename || `copied_${Date.now().toString(36)}.png`;
    await this.showShelfOnTab(tabId, res, filename, false);
    return true;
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

    await ensureOffscreenDocument();
    const requestId = generateToken('dlpng');
    const resp = (await chrome.runtime.sendMessage({
      type: 'OFFSCREEN_CREATE_PNG_BLOB_URL',
      requestId,
      pngBase64: record.pngBase64,
    } satisfies OffscreenMessage)) as { ok?: boolean; url?: string } | null;

    if (!resp?.ok || !resp.url) return false;

    const extOrigin = new URL(chrome.runtime.getURL('')).origin;
    if (!isExtensionOwnedBlobUrl(resp.url, extOrigin)) {
      return false;
    }

    const downloadId = await chrome.downloads.download({
      url: resp.url,
      filename: sanitizePngFilename(record.filename),
      saveAs: false,
    });

    const blobUrl = resp.url;
    const revokeLater = () => {
      void chrome.runtime
        .sendMessage({ type: 'OFFSCREEN_REVOKE_URL', url: blobUrl } satisfies OffscreenMessage)
        .catch(() => {});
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

    return true;
  }
}
