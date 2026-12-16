import type { BackgroundMessage, ContentMessage } from '../shared/messages.js';
import { isBackgroundSender } from '../shared/security.js';
import { derivePngFilename } from '../shared/storage.js';
import { CustomGifModal } from './custom-modal.js';
import { ImageDockManager } from './image-dock.js';
import { ToastManager } from './toast.js';
import {
  cancelInPageCapture,
  captureVideoInPage,
  extractVideoMetadata,
  findVideoAtPoint,
} from './video-finder.js';

let lastRightClickedVideo: HTMLVideoElement | null = null;
let lastHintSent: boolean | null = null;

// Dynamic armed-only state for detecting Chrome's native right-click "Copy image"
// Zero idle pointermove/focus listeners during normal browsing!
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

let pendingNativeImageCopy: PendingNativeCopy | null = null;
let nativeCopyFallbackTimer: number | null = null;
let nativeCopyListenersAttached = false;

function sendToBackground(msg: BackgroundMessage): void {
  chrome.runtime.sendMessage(msg).catch(() => {
    // Extension may have been reloaded; ignore cleanly
  });
}

const toastManager = new ToastManager((jobId) => {
  sendToBackground({ type: 'CANCEL_JOB', jobId });
});

const customModal = new CustomGifModal();

const imageDock = new ImageDockManager(
  (shelfToken) => {
    sendToBackground({ type: 'DOWNLOAD_SHELF_PNG', shelfToken });
  },
  (shelfToken) => {
    sendToBackground({ type: 'DISMISS_IMAGE_SHELF', shelfToken });
  }
);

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
  lastRightClickedVideo = video;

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
  if (!event.isTrusted) return;
  triggerNativeImageCopyCheck();
}

function onArmedFocus(): void {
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
  if (!pending || pending.checking) return;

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

  chrome.runtime
    .sendMessage({
      type: 'CHECK_CLIPBOARD_FOR_COPIED_IMAGE',
      suggestedFilename: pending.suggestedFilename,
    } satisfies BackgroundMessage)
    .then((res: unknown) => {
      const found = Boolean((res as { found?: boolean } | null)?.found);
      if (found || pending.attempts >= MAX_NATIVE_COPY_ATTEMPTS) {
        disarmNativeImageCopyCheck();
      } else if (pendingNativeImageCopy === pending) {
        pending.checking = false;
      }
    })
    .catch(() => {
      if (pendingNativeImageCopy === pending) {
        pending.checking = false;
      }
    });
}

// Only react to genuine user-initiated (isTrusted) events to block synthetic webpage spoofing
document.addEventListener(
  'mousedown',
  (event) => {
    if (!event.isTrusted) return;
    if (event.button === 2) {
      trackPointerMedia(event);
    } else if (pendingNativeImageCopy) {
      triggerNativeImageCopyCheck();
    }
  },
  true
);

document.addEventListener(
  'contextmenu',
  (event) => {
    if (!event.isTrusted) return;
    trackPointerMedia(event);
    const img = findImageAtPoint(event.clientX, event.clientY, event.target);
    if (img) {
      armNativeImageCopyCheck(img);
    } else {
      disarmNativeImageCopyCheck();
    }
  },
  true
);

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const str = typeof reader.result === 'string' ? reader.result : '';
      const idx = str.indexOf(',');
      resolve(idx >= 0 ? str.slice(idx + 1) : str);
    };
    reader.onerror = () => reject(new Error('Failed to read image'));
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

document.addEventListener(
  'copy',
  (event) => {
    if (!event.isTrusted) return;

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
  },
  true
);

chrome.runtime.onMessage.addListener(
  (
    rawMessage: ContentMessage,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response?: unknown) => void
  ) => {
    if (!rawMessage || typeof rawMessage !== 'object') return false;

    if (
      !isBackgroundSender(sender, chrome.runtime.id, chrome.runtime.getURL(''))
    ) {
      return false;
    }

    switch (rawMessage.type) {
      case 'INSPECT_RIGHT_CLICKED_VIDEO': {
        const meta = extractVideoMetadata(
          lastRightClickedVideo,
          rawMessage.fallbackSrcUrl
        );
        sendResponse(meta);
        return false;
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
        imageDock.show(rawMessage.payload, rawMessage.writeToClipboard);
        sendResponse({ ok: true });
        return false;
      }

      case 'HIDE_IMAGE_SHELF': {
        imageDock.hideFromRemote(rawMessage.shelfToken);
        sendResponse({ ok: true });
        return false;
      }

      case 'CAPTURE_VIDEO_IN_PAGE': {
        void captureVideoInPage(
          rawMessage.jobId,
          lastRightClickedVideo,
          rawMessage.options,
          rawMessage.fallbackSrcUrl
        ).then((result) => {
          sendResponse(result);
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

// Sync any persistent active PNG shelf onto this tab on load or when tab becomes visible
if (window === window.top) {
  const syncActiveShelf = () => {
    chrome.runtime
      .sendMessage({ type: 'GET_ACTIVE_IMAGE_SHELF' } satisfies BackgroundMessage)
      .then((res: unknown) => {
        const payload = (res as { payload?: import('../shared/types.js').ImageShelfPayload | null } | null)
          ?.payload;
        if (payload) {
          imageDock.show(payload, false);
        } else {
          imageDock.hideFromRemote();
        }
      })
      .catch(() => {
        // Ignore if extension context invalidated
      });
  };

  syncActiveShelf();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      syncActiveShelf();
    }
  });
}
