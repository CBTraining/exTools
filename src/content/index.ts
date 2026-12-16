import type { BackgroundMessage, ContentMessage } from '../shared/messages.js';
import { isBackgroundSender } from '../shared/security.js';
import { CustomGifModal } from './custom-modal.js';
import { ToastManager } from './toast.js';
import {
  cancelInPageCapture,
  captureVideoInPage,
  extractVideoMetadata,
  findVideoAtPoint,
} from './video-finder.js';

let lastRightClickedVideo: HTMLVideoElement | null = null;
let lastHintSent: boolean | null = null;

function sendToBackground(msg: BackgroundMessage): void {
  chrome.runtime.sendMessage(msg).catch(() => {
    // Extension may have been reloaded; ignore cleanly
  });
}

const toastManager = new ToastManager((jobId) => {
  sendToBackground({ type: 'CANCEL_JOB', jobId });
});

const customModal = new CustomGifModal();

function trackPointerVideo(event: MouseEvent): void {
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

// Capture right-click early on mousedown (before native menu renders) and on contextmenu
document.addEventListener(
  'mousedown',
  (event) => {
    if (event.button === 2) {
      trackPointerVideo(event);
    }
  },
  true
);

document.addEventListener(
  'contextmenu',
  (event) => {
    trackPointerVideo(event);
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

    // Only accept messages from our own extension background worker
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
