import {
  DROP_VIDEO_PORT_NAME,
  type BackgroundMessage,
  type ContentMessage,
  type DropVideoPortMessage,
  type QuickCopyImageResponse,
} from '../shared/messages.js';
import { isBackgroundSender } from '../shared/security.js';
import {
  derivePngFilename,
  formatBytes,
  onSettingsChanged,
} from '../shared/storage.js';
import type { ImageShelfState } from '../shared/types.js';
import { ColorPickerManager } from './color-picker.js';
import { CustomGifModal } from './custom-modal.js';
import { ImageDockManager } from './image-dock.js';
import { QuickVideoPrompt } from './quick-video-prompt.js';
import { ToastManager } from './toast.js';
import {
  detectDraggedMediaKind,
  VideoDropZoneManager,
} from './video-drop-zone.js';
import {
  cancelInPageCapture,
  captureVideoFrameInPage,
  captureVideoInPage,
  extractVideoMetadata,
  findImageAtPoint,
  findVideoAtPoint,
} from './video-finder.js';

let lastRightClickedVideoRef: WeakRef<HTMLVideoElement> | null = null;
let lastHintSent: boolean | null = null;
let tornDown = false;
let dropZoneEnabled = true;
let ctrlRightClickEnabled = true;
let gifSizeCapMb = 50;
let internalDragActive = false;
let unsubscribeSettings: (() => void) | null = null;

function getLastRightClickedVideo(): HTMLVideoElement | null {
  const video = lastRightClickedVideoRef?.deref() ?? null;
  if (video && !video.isConnected) {
    lastRightClickedVideoRef = null;
    return null;
  }
  return video;
}

const DROP_CHUNK_BYTES = 3 * 1024 * 1024; // 3 mb chunks (safe for 250mb+ videos)

function isExtensionContextValid(): boolean {
  if (tornDown) return false;
  try {
    return Boolean(typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id);
  } catch {
    return false;
  }
}

function teardownOrphanedScript(): void {
  if (tornDown) return;
  tornDown = true;
  lastRightClickedVideoRef = null;
  document.removeEventListener('mousedown', onDocumentMouseDown, true);
  document.removeEventListener('contextmenu', onDocumentContextMenu, true);
  document.removeEventListener('copy', onDocumentCopy, true);
  document.removeEventListener('visibilitychange', onVisibilityChange);
  window.removeEventListener('dragstart', onWindowDragStart, true);
  window.removeEventListener('dragenter', onWindowDragEnter, true);
  window.removeEventListener('dragover', onWindowDragOver, true);
  window.removeEventListener('dragleave', onWindowDragLeave, true);
  window.removeEventListener('drop', onWindowDropOrEnd, false);
  window.removeEventListener('dragend', onWindowDropOrEnd, true);
  window.removeEventListener('blur', onWindowDropOrEnd);
  if (unsubscribeSettings) {
    unsubscribeSettings();
    unsubscribeSettings = null;
  }
  videoDropZone.hide();
  quickVideoPrompt.dispose();
  colorPicker.closePrompt();
  customModal.close();
  toastManager.dismissAll();
  imageDock.dispose();
}

/**
 * Sends a message to the background worker safely.
 * Catches synchronous "Extension context invalidated." throws when the extension
 * is reloaded while tabs remain open, and cleanly detaches orphaned listeners.
 */
function safeSendMessage<T = unknown>(msg: BackgroundMessage): Promise<T | null> {
  if (!isExtensionContextValid()) {
    teardownOrphanedScript();
    return Promise.resolve(null);
  }
  try {
    return chrome.runtime.sendMessage(msg).then(
      (res) => res as T,
      () => {
        if (!isExtensionContextValid()) {
          teardownOrphanedScript();
        }
        return null;
      }
    );
  } catch {
    teardownOrphanedScript();
    return Promise.resolve(null);
  }
}

function sendToBackground(msg: BackgroundMessage): void {
  void safeSendMessage(msg);
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand('copy') when document is unfocused
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    (document.body || document.documentElement).appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function base64ToPngBlob(base64: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: 'image/png' });
}

async function tryWritePngPromiseToClipboard(
  blobPromise: Promise<Blob>
): Promise<boolean> {
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.write === 'function' &&
      typeof ClipboardItem !== 'undefined'
    ) {
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': blobPromise }),
      ]);
      return true;
    }
  } catch {
    // Fall through to post-resolve fallback or toast notice
  }
  return false;
}

async function tryWritePngBlobToClipboard(blob: Blob): Promise<boolean> {
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.write === 'function' &&
      typeof ClipboardItem !== 'undefined'
    ) {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return true;
    }
  } catch {
    // Ignore clipboard rejection
  }
  return false;
}

const toastManager = new ToastManager((jobId) => {
  sendToBackground({ type: 'CANCEL_JOB', jobId });
});

const customModal = new CustomGifModal();
const quickVideoPrompt = new QuickVideoPrompt();

const colorPicker = new ColorPickerManager(
  (hex, rgb) => {
    void copyTextToClipboard(hex);
    sendToBackground({ type: 'COLOR_PICKED', hex, rgb });
    toastManager.update({
      jobId: `color_${Date.now().toString(36)}`,
      category: 'color',
      accentColor: hex,
      phase: 'done',
      percent: 100,
      label: `Copied ${hex}`,
      detail: rgb || 'Copied hex color to clipboard',
    });
  },
  (message) => {
    toastManager.update({
      jobId: `color_err_${Date.now().toString(36)}`,
      category: 'color',
      phase: 'error',
      percent: 0,
      label: 'Color picker unavailable',
      error: message,
    });
  }
);

const imageDock = new ImageDockManager(
  (shelfToken) => {
    sendToBackground({ type: 'DOWNLOAD_SHELF_PNG', shelfToken });
  },
  (shelfToken) => {
    sendToBackground({ type: 'DISMISS_IMAGE_SHELF', shelfToken });
  },
  (shelfToken) => {
    sendToBackground({ type: 'SELECT_SHELF_ITEM', shelfToken });
  },
  () => {
    sendToBackground({ type: 'CLEAR_ALL_IMAGE_SHELF' });
  }
);

async function streamDroppedVideoFile(file: File): Promise<void> {
  if (!isExtensionContextValid()) {
    teardownOrphanedScript();
    return;
  }

  let port: chrome.runtime.Port;
  try {
    port = chrome.runtime.connect({ name: DROP_VIDEO_PORT_NAME });
  } catch {
    teardownOrphanedScript();
    return;
  }

  let disconnected = false;
  port.onDisconnect.addListener(() => {
    disconnected = true;
  });

  const post = (msg: DropVideoPortMessage) => {
    if (disconnected) return;
    port.postMessage(msg);
  };

  try {
    post({
      type: 'DROP_VIDEO_START',
      filename: file.name || 'dropped_video.mp4',
      mimeType: file.type || 'video/mp4',
      totalBytes: file.size,
    });

    for (let offset = 0; offset < file.size; offset += DROP_CHUNK_BYTES) {
      if (disconnected || tornDown) return;
      const slice = file.slice(offset, Math.min(file.size, offset + DROP_CHUNK_BYTES));
      const base64Chunk = await blobToBase64(slice);
      post({
        type: 'DROP_VIDEO_CHUNK',
        base64Chunk,
      });
    }

    if (!disconnected && !tornDown) {
      post({ type: 'DROP_VIDEO_END' });
    }
  } catch {
    try {
      port.disconnect();
    } catch {
      // Ignore
    }
  }
}

async function handleDroppedImageFile(
  file: File,
  mode: 'png' | 'compress'
): Promise<void> {
  if (!isExtensionContextValid()) {
    teardownOrphanedScript();
    return;
  }
  try {
    const base64Data = await blobToBase64(file);
    sendToBackground({
      type: 'DROP_IMAGE_BASE64',
      mode,
      mimeType: file.type || 'image/png',
      base64Data,
      filename: file.name || 'dropped_image.png',
    });
  } catch {
    toastManager.update({
      jobId: `drop_img_err_${Date.now().toString(36)}`,
      category: 'image',
      phase: 'error',
      percent: 0,
      label: 'Could not read image',
      error: `Failed to read ${file.name || 'dropped image'}.`,
    });
  }
}

const videoDropZone = new VideoDropZoneManager(
  (file) => {
    void streamDroppedVideoFile(file);
  },
  (file, mode) => {
    void handleDroppedImageFile(file, mode);
  },
  (filename) => {
    toastManager.update({
      jobId: `drop_err_${Date.now().toString(36)}`,
      category: 'media',
      phase: 'error',
      percent: 0,
      label: 'Unsupported file dropped',
      error: `${filename} is not a supported video or image.`,
    });
  }
);

function onWindowDragStart(): void {
  internalDragActive = true;
  videoDropZone.hide();
}

function onWindowDragEnter(event: DragEvent): void {
  if (!event.isTrusted || tornDown || !dropZoneEnabled) return;
  const kind = detectDraggedMediaKind(event, internalDragActive);
  if (!kind) return;
  videoDropZone.show(kind);
}

function onWindowDragOver(event: DragEvent): void {
  if (!event.isTrusted || tornDown || !dropZoneEnabled) return;
  const kind = detectDraggedMediaKind(event, internalDragActive);
  if (kind) {
    videoDropZone.show(kind);
  }
}

function onWindowDragLeave(event: DragEvent): void {
  if (tornDown) return;
  if (event.relatedTarget === null && event.clientX <= 0 && event.clientY <= 0) {
    videoDropZone.hide();
  }
}

function onWindowDropOrEnd(): void {
  internalDragActive = false;
  videoDropZone.hide();
}

function trackPointerMedia(event: MouseEvent): void {
  const { video, isOverlayHit } = findVideoAtPoint(
    event.clientX,
    event.clientY,
    event.target
  );
  lastRightClickedVideoRef = video ? new WeakRef(video) : null;

  if (lastHintSent !== isOverlayHit) {
    lastHintSent = isOverlayHit;
    sendToBackground({
      type: 'CONTEXT_TARGET_HINT',
      hasOverlayVideo: isOverlayHit,
    });
  }
}

function onDocumentMouseDown(event: MouseEvent): void {
  if (!event.isTrusted || tornDown) return;
  if (event.button === 2) {
    trackPointerMedia(event);
  }
}

async function extractImageBase64InPage(
  img: HTMLImageElement,
  src: string
): Promise<{ mimeType: string; base64Data: string } | null> {
  if (src.startsWith('data:image/')) {
    const comma = src.indexOf(',');
    if (comma > 0) {
      return {
        mimeType: src.slice(5, comma).split(';')[0] || 'image/png',
        base64Data: src.slice(comma + 1),
      };
    }
  }

  if (src.startsWith('blob:')) {
    try {
      const resp = await fetch(src);
      if (resp.ok) {
        const blob = await resp.blob();
        if (blob.size > 0) {
          const base64Data = await blobToBase64(blob);
          return { mimeType: blob.type || 'image/png', base64Data };
        }
      }
    } catch {
      // Fall through to canvas extraction
    }
  }

  try {
    const w = img.naturalWidth || Math.round(img.clientWidth);
    const h = img.naturalHeight || Math.round(img.clientHeight);
    if (w > 0 && h > 0) {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, w, h);
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/png')
        );
        if (blob && blob.size > 0) {
          const base64Data = await blobToBase64(blob);
          return { mimeType: 'image/png', base64Data };
        }
      }
    }
  } catch {
    // Tainted cross-origin canvas; background offscreen fetcher handles HTTP(S) URLs
  }

  return null;
}

function handleCtrlRightClickImage(img: HTMLImageElement): void {
  const src = img.currentSrc || img.src;
  if (!src) return;

  const suggestedFilename = derivePngFilename(src, window.location.href);
  const toastId = `qcopy_${Date.now().toString(36)}`;

  const resPromise: Promise<QuickCopyImageResponse | null> = (async () => {
    if (src.startsWith('data:image/') || src.startsWith('blob:')) {
      const extracted = await extractImageBase64InPage(img, src);
      if (!extracted) {
        return { ok: false, error: 'Could not read image data.' };
      }
      return await safeSendMessage<QuickCopyImageResponse>({
        type: 'QUICK_COPY_IMAGE',
        mimeType: extracted.mimeType,
        base64Data: extracted.base64Data,
        suggestedFilename,
      });
    }

    if (/^https?:\/\//i.test(src)) {
      return await safeSendMessage<QuickCopyImageResponse>({
        type: 'QUICK_COPY_IMAGE',
        imageUrl: src,
        suggestedFilename,
      });
    }

    const extracted = await extractImageBase64InPage(img, src);
    if (!extracted) {
      return { ok: false, error: 'Unsupported image source.' };
    }
    return await safeSendMessage<QuickCopyImageResponse>({
      type: 'QUICK_COPY_IMAGE',
      mimeType: extracted.mimeType,
      base64Data: extracted.base64Data,
      suggestedFilename,
    });
  })();

  // Start clipboard write synchronously inside the trusted Ctrl+right-click gesture
  // using a Promise-backed ClipboardItem so Chrome keeps user activation across async fetch/decode.
  const blobPromise = resPromise.then((res) => {
    if (!res || !res.ok || !res.pngBase64) {
      throw new Error(res?.error || 'Could not decode image.');
    }
    return base64ToPngBlob(res.pngBase64);
  });
  // Prevent unhandled rejection if ClipboardItem is unsupported
  blobPromise.catch(() => {});

  const gestureWritePromise = tryWritePngPromiseToClipboard(blobPromise);

  void Promise.all([resPromise, gestureWritePromise]).then(
    async ([res, copiedInGesture]) => {
      if (tornDown) return;
      if (!res || !res.ok || !res.pngBase64) {
        toastManager.update({
          jobId: toastId,
          category: 'image',
          phase: 'error',
          percent: 0,
          label: 'Could not copy image',
          error: res?.error || 'Image could not be copied.',
        });
        return;
      }

      let copied = copiedInGesture;
      if (!copied) {
        copied = await tryWritePngBlobToClipboard(base64ToPngBlob(res.pngBase64));
      }

      const dims = res.width && res.height ? `${res.width}×${res.height}` : '';
      const sizeStr = res.bytes ? formatBytes(res.bytes) : '';
      const detailParts = [res.filename || suggestedFilename, dims, sizeStr].filter(Boolean);

      toastManager.update({
        jobId: toastId,
        category: 'image',
        phase: copied ? 'done' : 'error',
        percent: copied ? 100 : 0,
        label: copied ? 'Copied image to clipboard' : 'Clipboard write blocked',
        detail: copied ? detailParts.join(' · ') : undefined,
        error: copied
          ? undefined
          : 'Click Copy on the top-right dock to copy this png.',
      });
    }
  );
}

function onDocumentContextMenu(event: MouseEvent): void {
  if (!event.isTrusted || tornDown) return;
  trackPointerMedia(event);

  if (
    !ctrlRightClickEnabled ||
    !event.ctrlKey ||
    event.altKey ||
    event.metaKey ||
    event.button !== 2
  ) {
    return;
  }

  quickVideoPrompt.close();

  // Prioritize direct <video> or direct <img> hits, then overlay-covered videos, then overlay-covered images
  let hitVideo: HTMLVideoElement | null = null;
  let hitImage: HTMLImageElement | null = null;

  if (event.target instanceof HTMLVideoElement) {
    hitVideo = event.target;
  } else if (event.target instanceof HTMLImageElement) {
    hitImage = findImageAtPoint(event.clientX, event.clientY, event.target);
  }

  if (!hitVideo && !hitImage) {
    const videoCandidate = findVideoAtPoint(
      event.clientX,
      event.clientY,
      event.target
    );
    if (videoCandidate.video) {
      hitVideo = videoCandidate.video;
    } else {
      hitImage = findImageAtPoint(event.clientX, event.clientY, event.target);
    }
  }

  if (hitVideo) {
    event.preventDefault();
    event.stopPropagation();
    lastRightClickedVideoRef = new WeakRef(hitVideo);
    const duration =
      Number.isFinite(hitVideo.duration) && hitVideo.duration > 0
        ? hitVideo.duration
        : 0;
    quickVideoPrompt.open(
      event.clientX,
      event.clientY,
      {
        width: hitVideo.videoWidth || Math.round(hitVideo.clientWidth) || 0,
        height: hitVideo.videoHeight || Math.round(hitVideo.clientHeight) || 0,
        duration,
        sizeCapMb: gifSizeCapMb,
      },
      (mode) => {
        sendToBackground({ type: 'QUICK_VIDEO_ACTION', mode });
      }
    );
    return;
  }

  if (hitImage) {
    event.preventDefault();
    event.stopPropagation();
    handleCtrlRightClickImage(hitImage);
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const str = typeof reader.result === 'string' ? reader.result : '';
      const idx = str.indexOf(',');
      resolve(idx >= 0 ? str.slice(idx + 1) : str);
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(blob);
  });
}

function findSelectedImage(): HTMLImageElement | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;

  const anchor = sel.anchorNode;
  if (anchor instanceof HTMLImageElement) return anchor;
  if (anchor instanceof Element) {
    const img = anchor.querySelector('img');
    if (img) return img;
  }

  try {
    const frag = sel.getRangeAt(0).cloneContents();
    const img = frag.querySelector('img');
    if (img instanceof HTMLImageElement && (img.currentSrc || img.src)) {
      return img;
    }
  } catch {
    // Ignore restricted ranges
  }
  return null;
}

function onDocumentCopy(event: ClipboardEvent): void {
  if (!event.isTrusted || tornDown) return;

  const items = event.clipboardData?.items;
  if (items) {
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file && file.size > 0) {
          void blobToBase64(file)
            .then((base64Data) => {
              sendToBackground({
                type: 'IMAGE_COPIED_BASE64',
                mimeType: file.type || 'image/png',
                base64Data,
                suggestedFilename: file.name || undefined,
              });
            })
            .catch(() => {});
          return;
        }
      }
    }
  }

  const img =
    (document.activeElement instanceof HTMLImageElement
      ? document.activeElement
      : null) || findSelectedImage();

  if (img) {
    const src = img.currentSrc || img.src;
    if (src) {
      if (src.startsWith('data:image/')) {
        const comma = src.indexOf(',');
        if (comma > 0) {
          const mimeType = src.slice(5, comma).split(';')[0] || 'image/png';
          sendToBackground({
            type: 'IMAGE_COPIED_BASE64',
            mimeType,
            base64Data: src.slice(comma + 1),
            suggestedFilename: derivePngFilename(undefined, window.location.href),
          });
        }
      } else if (/^https?:\/\//i.test(src)) {
        sendToBackground({
          type: 'IMAGE_COPIED_BY_URL',
          imageUrl: src,
          suggestedFilename: derivePngFilename(src, window.location.href),
        });
      }
    }
  }
}

function syncContentBootstrap(): void {
  if (tornDown) return;
  void safeSendMessage<{
    state?: ImageShelfState;
    dropZoneEnabled?: boolean;
    imageCompressCapMb?: number;
    ctrlRightClickEnabled?: boolean;
    gifSizeCapMb?: number;
  }>({
    type: 'GET_CONTENT_BOOTSTRAP',
  }).then((res) => {
    if (!res) return;
    if (window === window.top && res.state) {
      if (res.state.items.length > 0) {
        imageDock.show(res.state, false);
      } else {
        imageDock.hideFromRemote();
      }
    }
    if (typeof res.dropZoneEnabled === 'boolean') {
      dropZoneEnabled = res.dropZoneEnabled;
      if (!dropZoneEnabled) {
        videoDropZone.hide();
      }
    }
    if (typeof res.imageCompressCapMb === 'number') {
      videoDropZone.setImageCompressCapMb(res.imageCompressCapMb);
    }
    if (typeof res.ctrlRightClickEnabled === 'boolean') {
      ctrlRightClickEnabled = res.ctrlRightClickEnabled;
      if (!ctrlRightClickEnabled) {
        quickVideoPrompt.close();
      }
    }
    if (typeof res.gifSizeCapMb === 'number' && Number.isFinite(res.gifSizeCapMb)) {
      gifSizeCapMb = Math.max(1, Math.min(500, Math.round(res.gifSizeCapMb)));
    }
  });
}

function onVisibilityChange(): void {
  if (document.visibilityState === 'visible') {
    syncContentBootstrap();
  }
}

document.addEventListener('mousedown', onDocumentMouseDown, { capture: true, passive: true });
document.addEventListener('contextmenu', onDocumentContextMenu, { capture: true, passive: false });
document.addEventListener('copy', onDocumentCopy, { capture: true, passive: true });

if (isExtensionContextValid()) {
  try {
    unsubscribeSettings = onSettingsChanged((next) => {
      if (tornDown) return;
      ctrlRightClickEnabled = next.enableCtrlRightClick;
      if (!ctrlRightClickEnabled) {
        quickVideoPrompt.close();
      }
      gifSizeCapMb = Math.max(1, Math.min(500, Math.round(next.gifDefaults.sizeCapMb || 50)));
      if (window === window.top) {
        dropZoneEnabled = next.enableVideoDropZone;
        if (!dropZoneEnabled) {
          videoDropZone.hide();
        }
        videoDropZone.setImageCompressCapMb(next.imageShelf.compressCapMb);
      }
    });
  } catch {
    // Ignore restricted storage contexts
  }

  chrome.runtime.onMessage.addListener(
    (
      rawMessage: ContentMessage,
      sender: chrome.runtime.MessageSender,
      sendResponse: (response?: unknown) => void
    ) => {
      if (!rawMessage || typeof rawMessage !== 'object' || !isExtensionContextValid()) {
        return false;
      }

      try {
        if (
          !isBackgroundSender(sender, chrome.runtime.id, chrome.runtime.getURL(''))
        ) {
          return false;
        }
      } catch {
        teardownOrphanedScript();
        return false;
      }

      switch (rawMessage.type) {
        case 'INSPECT_RIGHT_CLICKED_VIDEO': {
          const meta = extractVideoMetadata(
            getLastRightClickedVideo(),
            rawMessage.fallbackSrcUrl
          );
          sendResponse(meta);
          return false;
        }

        case 'CAPTURE_VIDEO_FRAME_IN_PAGE': {
          void captureVideoFrameInPage(
            getLastRightClickedVideo(),
            rawMessage.fallbackSrcUrl
          ).then((res) => {
            try {
              sendResponse(res);
            } catch {
              // Ignore closed channel
            }
          });
          return true;
        }

        case 'OPEN_CUSTOM_GIF_MODAL': {
          const modalToken = rawMessage.modalToken;
          customModal.open(rawMessage.metadata, rawMessage.settings, (options) => {
            sendToBackground({
              type: 'START_CUSTOM_GIF_JOB',
              modalToken,
              options,
            });
          });
          sendResponse({ ok: true });
          return false;
        }

        case 'JOB_PROGRESS_UPDATE': {
          toastManager.update(rawMessage.update);
          return false;
        }

        case 'SHOW_IMAGE_SHELF': {
          imageDock.show(rawMessage.state, rawMessage.writeToClipboard);
          sendResponse({ ok: true });
          return false;
        }

        case 'HIDE_IMAGE_SHELF': {
          imageDock.hideFromRemote(rawMessage.shelfToken);
          sendResponse({ ok: true });
          return false;
        }

        case 'COPY_TEXT_TO_CLIPBOARD': {
          void copyTextToClipboard(rawMessage.text).then((ok) => {
            toastManager.update({
              jobId: `copy_${Date.now().toString(36)}`,
              category: rawMessage.category ?? 'link',
              accentColor: rawMessage.accentColor,
              phase: ok ? 'done' : 'error',
              percent: ok ? 100 : 0,
              label: ok ? rawMessage.label : 'Could not copy to clipboard',
              detail: ok ? rawMessage.detail : undefined,
              error: ok ? undefined : 'Clipboard write was blocked on this page.',
            });
          });
          sendResponse({ ok: true });
          return false;
        }

        case 'OPEN_EYE_DROPPER': {
          void colorPicker.start();
          sendResponse({ ok: true });
          return false;
        }

        case 'CAPTURE_VIDEO_IN_PAGE': {
          void captureVideoInPage(
            rawMessage.jobId,
            getLastRightClickedVideo(),
            rawMessage.options,
            rawMessage.fallbackSrcUrl
          ).then((result) => {
            try {
              sendResponse(result);
            } catch {
              // Ignore if channel closed during reload
            }
          });
          return true;
        }

        case 'CANCEL_IN_PAGE_CAPTURE': {
          cancelInPageCapture(rawMessage.jobId);
          return false;
        }

        default:
          return false;
      }
    }
  );
}

// Sync settings across all frames; top frame also syncs persistent PNG stack and drop zone
syncContentBootstrap();
if (window === window.top) {
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('dragstart', onWindowDragStart, { capture: true, passive: true });
  window.addEventListener('dragenter', onWindowDragEnter, { capture: true, passive: true });
  window.addEventListener('dragover', onWindowDragOver, { capture: true, passive: true });
  window.addEventListener('dragleave', onWindowDragLeave, { capture: true, passive: true });
  window.addEventListener('drop', onWindowDropOrEnd, { capture: false, passive: true });
  window.addEventListener('dragend', onWindowDropOrEnd, { capture: true, passive: true });
  window.addEventListener('blur', onWindowDropOrEnd, { passive: true });
}
