import {
  DROP_VIDEO_PORT_NAME,
  type BackgroundMessage,
  type ContentMessage,
  type DropVideoPortMessage,
} from '../shared/messages.js';
import { isBackgroundSender } from '../shared/security.js';
import { derivePngFilename } from '../shared/storage.js';
import type { ImageShelfState } from '../shared/types.js';
import { ColorPickerManager } from './color-picker.js';
import { CustomGifModal } from './custom-modal.js';
import { ImageDockManager } from './image-dock.js';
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
  findVideoAtPoint,
} from './video-finder.js';

let lastRightClickedVideoRef: WeakRef<HTMLVideoElement> | null = null;
let lastHintSent: boolean | null = null;
let tornDown = false;
let dropZoneEnabled = true;
let internalDragActive = false;

function getLastRightClickedVideo(): HTMLVideoElement | null {
  const video = lastRightClickedVideoRef?.deref() ?? null;
  if (video && !video.isConnected) {
    lastRightClickedVideoRef = null;
    return null;
  }
  return video;
}

interface PendingNativeCopy {
  suggestedFilename: string;
  expiresAt: number;
  checking: boolean;
  attempts: number;
  lastCheckAt: number;
}

const MAX_NATIVE_COPY_ATTEMPTS = 3;
const NATIVE_COPY_COOLDOWN_MS = 600;
const NATIVE_COPY_WINDOW_MS = 10_000;
const DROP_CHUNK_BYTES = 3 * 1024 * 1024; // 3 mb chunks (safe for 250mb+ videos)

let pendingNativeImageCopy: PendingNativeCopy | null = null;
let nativeCopyFallbackTimer: number | null = null;
let nativeCopyListenersAttached = false;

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
  disarmNativeImageCopyCheck();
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
  videoDropZone.hide();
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

const toastManager = new ToastManager((jobId) => {
  sendToBackground({ type: 'CANCEL_JOB', jobId });
});

const customModal = new CustomGifModal();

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

function findImageAtPoint(
  clientX: number,
  clientY: number,
  directTarget: EventTarget | null
): HTMLImageElement | null {
  if (directTarget instanceof HTMLImageElement) return directTarget;
  if (directTarget instanceof Element) {
    const closest = directTarget.closest('img');
    if (closest instanceof HTMLImageElement) return closest;
  }
  const elements = document.elementsFromPoint(clientX, clientY);
  for (const el of elements) {
    if (el instanceof HTMLImageElement) return el;
  }
  return null;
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

function disarmNativeImageCopyCheck(): void {
  pendingNativeImageCopy = null;
  if (nativeCopyFallbackTimer !== null) {
    window.clearTimeout(nativeCopyFallbackTimer);
    nativeCopyFallbackTimer = null;
  }
  if (nativeCopyListenersAttached) {
    document.removeEventListener('pointermove', onArmedPointerMove, true);
    window.removeEventListener('focus', onArmedFocus);
    nativeCopyListenersAttached = false;
  }
}

function onArmedPointerMove(event: PointerEvent): void {
  if (!event.isTrusted || tornDown) return;
  triggerNativeImageCopyCheck();
}

function onArmedFocus(): void {
  if (tornDown) return;
  triggerNativeImageCopyCheck();
}

function armNativeImageCopyCheck(img: HTMLImageElement): void {
  disarmNativeImageCopyCheck();

  const imgUrl = img.currentSrc || img.src || undefined;
  const suggestedFilename = derivePngFilename(imgUrl, window.location.href);
  pendingNativeImageCopy = {
    suggestedFilename,
    expiresAt: Date.now() + NATIVE_COPY_WINDOW_MS,
    checking: false,
    attempts: 0,
    lastCheckAt: 0,
  };

  document.addEventListener('pointermove', onArmedPointerMove, {
    passive: true,
    capture: true,
  });
  window.addEventListener('focus', onArmedFocus);
  nativeCopyListenersAttached = true;

  nativeCopyFallbackTimer = window.setTimeout(() => {
    triggerNativeImageCopyCheck();
  }, 900);
}

function triggerNativeImageCopyCheck(): void {
  const pending = pendingNativeImageCopy;
  if (!pending || pending.checking || tornDown) return;

  const now = Date.now();
  if (now > pending.expiresAt || pending.attempts >= MAX_NATIVE_COPY_ATTEMPTS) {
    disarmNativeImageCopyCheck();
    return;
  }
  if (now - pending.lastCheckAt < NATIVE_COPY_COOLDOWN_MS) {
    return;
  }

  pending.checking = true;
  pending.attempts++;
  pending.lastCheckAt = now;

  void safeSendMessage<{ found?: boolean }>({
    type: 'CHECK_CLIPBOARD_FOR_COPIED_IMAGE',
    suggestedFilename: pending.suggestedFilename,
  }).then((res) => {
    const found = Boolean(res?.found);
    if (found || pending.attempts >= MAX_NATIVE_COPY_ATTEMPTS || tornDown) {
      disarmNativeImageCopyCheck();
    } else if (pendingNativeImageCopy === pending) {
      pending.checking = false;
    }
  });
}

function onDocumentMouseDown(event: MouseEvent): void {
  if (!event.isTrusted || tornDown) return;
  if (event.button === 2) {
    trackPointerMedia(event);
  } else if (pendingNativeImageCopy) {
    triggerNativeImageCopyCheck();
  }
}

function onDocumentContextMenu(event: MouseEvent): void {
  if (!event.isTrusted || tornDown) return;
  trackPointerMedia(event);
  const img = findImageAtPoint(event.clientX, event.clientY, event.target);
  if (img) {
    armNativeImageCopyCheck(img);
  } else {
    disarmNativeImageCopyCheck();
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
  }>({
    type: 'GET_CONTENT_BOOTSTRAP',
  }).then((res) => {
    if (!res) return;
    if (res.state) {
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
  });
}

function onVisibilityChange(): void {
  if (document.visibilityState === 'visible') {
    syncContentBootstrap();
  }
}

document.addEventListener('mousedown', onDocumentMouseDown, { capture: true, passive: true });
document.addEventListener('contextmenu', onDocumentContextMenu, { capture: true, passive: true });
document.addEventListener('copy', onDocumentCopy, { capture: true, passive: true });

if (isExtensionContextValid()) {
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
          disarmNativeImageCopyCheck();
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

// Sync persistent PNG stack and media drop-zone preference in one call on top frame
if (window === window.top) {
  syncContentBootstrap();
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('dragstart', onWindowDragStart, { capture: true, passive: true });
  window.addEventListener('dragenter', onWindowDragEnter, { capture: true, passive: true });
  window.addEventListener('dragover', onWindowDragOver, { capture: true, passive: true });
  window.addEventListener('dragleave', onWindowDragLeave, { capture: true, passive: true });
  window.addEventListener('drop', onWindowDropOrEnd, { capture: false, passive: true });
  window.addEventListener('dragend', onWindowDropOrEnd, { capture: true, passive: true });
  window.addEventListener('blur', onWindowDropOrEnd, { passive: true });
}
