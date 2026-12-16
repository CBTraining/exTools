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

// Tracks right-clicking an <img> so we can detect Chrome's native "Copy image" cleanly
let pendingNativeImageCopy: {
  suggestedFilename: string;
  expiresAt: number;
  checking: boolean;
} | null = null;
let nativeCopyFallbackTimer: number | null = null;

function sendToBackground(msg: BackgroundMessage): void {
  chrome.runtime.sendMessage(msg).catch(() => {
    // Extension may have been reloaded; ignore cleanly
  });
}

const toastManager = new ToastManager((jobId) => {
  sendToBackground({ type: 'CANCEL_JOB', jobId });
});

const customModal = new CustomGifModal();

const imageDock = new ImageDockManager((shelfToken) => {
  sendToBackground({ type: 'DOWNLOAD_SHELF_PNG', shelfToken });
});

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

function armNativeImageCopyCheck(img: HTMLImageElement): void {
  const imgUrl = img.currentSrc || img.src || undefined;
  const suggestedFilename = derivePngFilename(imgUrl, window.location.href);
  pendingNativeImageCopy = {
    suggestedFilename,
    expiresAt: Date.now() + 12000,
    checking: false,
  };

  if (nativeCopyFallbackTimer !== null) {
    window.clearTimeout(nativeCopyFallbackTimer);
  }
  // Gentle post-menu check in case user uses keyboard arrow + Enter on native "Copy image"
  nativeCopyFallbackTimer = window.setTimeout(() => {
    triggerNativeImageCopyCheck();
  }, 900);
}

function triggerNativeImageCopyCheck(): void {
  const pending = pendingNativeImageCopy;
  if (!pending || pending.checking) return;
  if (Date.now() > pending.expiresAt) {
    pendingNativeImageCopy = null;
    return;
  }

  pending.checking = true;
  chrome.runtime
    .sendMessage({
      type: 'CHECK_CLIPBOARD_FOR_COPIED_IMAGE',
      suggestedFilename: pending.suggestedFilename,
    } satisfies BackgroundMessage)
    .then((res: unknown) => {
      const found = Boolean((res as { found?: boolean } | null)?.found);
      if (found) {
        pendingNativeImageCopy = null;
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

// Capture right-click early on mousedown (before native menu renders) and on contextmenu
document.addEventListener(
  'mousedown',
  (event) => {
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
    trackPointerMedia(event);
    const img = findImageAtPoint(event.clientX, event.clientY, event.target);
    if (img) {
      armNativeImageCopyCheck(img);
    } else {
      pendingNativeImageCopy = null;
    }
  },
  true
);

// After user closes Chrome's native context menu by clicking "Copy image", mouse/focus resumes
document.addEventListener(
  'pointermove',
  () => {
    if (pendingNativeImageCopy && !pendingNativeImageCopy.checking) {
      triggerNativeImageCopyCheck();
    }
  },
  { passive: true, capture: true }
);

window.addEventListener('focus', () => {
  if (pendingNativeImageCopy && !pendingNativeImageCopy.checking) {
    triggerNativeImageCopyCheck();
  }
});

// Handle Ctrl/Cmd+C copies containing an image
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
    // 1) Check if clipboardData already carries an image file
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

    // 2) Check if an <img> is currently selected or focused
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
        pendingNativeImageCopy = null;
        imageDock.show(rawMessage.payload, rawMessage.writeToClipboard);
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
