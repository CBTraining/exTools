import { createActionRegistry } from '../actions/index.js';
import {
  DROP_VIDEO_PORT_NAME,
  type BackgroundMessage,
  type PopupStateResponse,
} from '../shared/messages.js';
import {
  isExtensionOwnSender,
  isOffscreenSender,
  isPopupSender,
} from '../shared/security.js';
import {
  getRecentJobs,
  getSettings,
  onSettingsChanged,
  resetSettings,
  saveSettings,
} from '../shared/storage.js';
import { ImageShelfManager } from './image-shelf-manager.js';
import { GifJobManager } from './job-manager.js';

const jobManager = new GifJobManager();
const imageShelfManager = new ImageShelfManager();
let settingsWriteQueue: Promise<void> = Promise.resolve();

const registry = createActionRegistry({
  videoToGif: {
    startInstantConversion: (ctx, mode) =>
      jobManager.startInstantConversion(ctx, mode),
    openCustomModal: (ctx) => jobManager.openCustomModal(ctx),
  },
  imageShelf: {
    copyImageAsPng: (ctx) => imageShelfManager.copyImageAsPngFromContextMenu(ctx),
  },
});

async function syncMenusFromStorage(): Promise<void> {
  const settings = await getSettings();
  await registry.rebuildContextMenus(settings);
}

chrome.runtime.onInstalled.addListener(() => {
  void syncMenusFromStorage();
});

chrome.runtime.onStartup.addListener(() => {
  void syncMenusFromStorage();
});

onSettingsChanged((nextSettings) => {
  void registry.rebuildContextMenus(nextSettings);
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  void (async () => {
    const settings = await getSettings();
    await registry.handleMenuClick(info, tab, settings);
  })();
});

// Keep the active PNG shelf visible as the user switches between tabs or navigates
chrome.tabs.onActivated.addListener(({ tabId }) => {
  void (async () => {
    try {
      const tab = await chrome.tabs.get(tabId);
      await imageShelfManager.syncShelfToTab(tabId, tab.url);
    } catch {
      // Tab may have closed
    }
  })();
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.active) {
    void imageShelfManager.syncShelfToTab(tabId, tab.url);
  }
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== DROP_VIDEO_PORT_NAME) return;
  if (!port.sender || !isExtensionOwnSender(port.sender, chrome.runtime.id)) {
    port.disconnect();
    return;
  }
  jobManager.handleDroppedVideoPort(port);
});

chrome.runtime.onMessage.addListener(
  (
    rawMessage: BackgroundMessage,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response?: unknown) => void
  ) => {
    if (!rawMessage || typeof rawMessage !== 'object') return false;

    const runtimeId = chrome.runtime.id;
    if (!isExtensionOwnSender(sender, runtimeId)) {
      return false;
    }

    const popupPrefix = chrome.runtime.getURL('popup/');
    const offscreenUrl = chrome.runtime.getURL('offscreen/offscreen.html');

    switch (rawMessage.type) {
      case 'CONTEXT_TARGET_HINT': {
        if (sender.tab?.id === undefined) return false;
        void registry.setOverlayVideoMenuVisible(Boolean(rawMessage.hasOverlayVideo));
        return false;
      }

      case 'START_CUSTOM_GIF_JOB': {
        const tabId = sender.tab?.id;
        const frameId = sender.frameId ?? 0;
        if (tabId === undefined) {
          sendResponse({ ok: false, error: 'Invalid sender' });
          return false;
        }
        void jobManager
          .startCustomJob(tabId, frameId, rawMessage.modalToken, rawMessage.options)
          .then((ok) => sendResponse({ ok }));
        return true;
      }

      case 'CANCEL_JOB': {
        const tabId = sender.tab?.id;
        if (tabId === undefined) {
          sendResponse({ ok: false });
          return false;
        }
        const ok = jobManager.cancelJob(rawMessage.jobId, tabId);
        sendResponse({ ok });
        return false;
      }

      case 'IMAGE_COPIED_BY_URL': {
        const tabId = sender.tab?.id;
        if (tabId === undefined) return false;
        const pageUrl = sender.url ?? sender.tab?.url ?? '';
        void imageShelfManager.handleCopiedImageUrl(
          tabId,
          pageUrl,
          rawMessage.imageUrl,
          rawMessage.suggestedFilename
        );
        return false;
      }

      case 'IMAGE_COPIED_BASE64': {
        const tabId = sender.tab?.id;
        if (tabId === undefined) return false;
        void imageShelfManager.handleCopiedImageBase64(
          tabId,
          rawMessage.mimeType,
          rawMessage.base64Data,
          rawMessage.suggestedFilename,
          false
        );
        return false;
      }

      case 'CHECK_CLIPBOARD_FOR_COPIED_IMAGE': {
        const tabId = sender.tab?.id;
        if (tabId === undefined) return false;
        void imageShelfManager
          .checkClipboardForCopiedImage(tabId, rawMessage.suggestedFilename)
          .then((found) => sendResponse({ found }));
        return true;
      }

      case 'GET_ACTIVE_IMAGE_SHELF': {
        if (sender.tab?.id === undefined || (sender.frameId ?? 0) !== 0) {
          sendResponse({ payload: null });
          return false;
        }
        void imageShelfManager
          .getActiveShelf()
          .then((payload) => sendResponse({ payload }));
        return true;
      }

      case 'GET_DROP_ZONE_ENABLED': {
        if (sender.tab?.id === undefined || (sender.frameId ?? 0) !== 0) {
          sendResponse({ enabled: false });
          return false;
        }
        void getSettings().then((s) => sendResponse({ enabled: s.enableVideoDropZone }));
        return true;
      }

      case 'DOWNLOAD_SHELF_PNG': {
        if (sender.tab?.id === undefined) {
          sendResponse({ ok: false });
          return false;
        }
        void imageShelfManager
          .downloadShelfPng(rawMessage.shelfToken)
          .then((ok) => sendResponse({ ok }));
        return true;
      }

      case 'DISMISS_IMAGE_SHELF': {
        if (sender.tab?.id !== undefined) {
          void imageShelfManager.dismissShelf(rawMessage.shelfToken);
        }
        return false;
      }

      case 'GET_POPUP_STATE': {
        if (!isPopupSender(sender, runtimeId, popupPrefix)) {
          return false;
        }
        void (async () => {
          const [settings, recentJobs] = await Promise.all([
            getSettings(),
            getRecentJobs(),
          ]);
          const response: PopupStateResponse = {
            settings,
            actions: registry.getDescriptors(settings),
            recentJobs,
          };
          sendResponse(response);
        })();
        return true;
      }

      case 'UPDATE_SETTINGS': {
        if (!isPopupSender(sender, runtimeId, popupPrefix)) {
          return false;
        }
        settingsWriteQueue = settingsWriteQueue
          .catch(() => {})
          .then(async () => {
            const updated = await saveSettings(rawMessage.patch);
            await registry.rebuildContextMenus(updated);
            sendResponse({
              settings: updated,
              actions: registry.getDescriptors(updated),
            });
          });
        return true;
      }

      case 'RESET_SETTINGS': {
        if (!isPopupSender(sender, runtimeId, popupPrefix)) {
          return false;
        }
        settingsWriteQueue = settingsWriteQueue
          .catch(() => {})
          .then(async () => {
            const fresh = await resetSettings();
            await registry.rebuildContextMenus(fresh);
            sendResponse({
              settings: fresh,
              actions: registry.getDescriptors(fresh),
            });
          });
        return true;
      }

      case 'OFFSCREEN_JOB_PROGRESS': {
        if (!isOffscreenSender(sender, runtimeId, offscreenUrl)) {
          return false;
        }
        jobManager.handleOffscreenProgress(rawMessage.update);
        return false;
      }

      case 'OFFSCREEN_JOB_COMPLETE': {
        if (!isOffscreenSender(sender, runtimeId, offscreenUrl)) {
          return false;
        }
        void jobManager.handleOffscreenComplete(rawMessage);
        return false;
      }

      case 'OFFSCREEN_JOB_ERROR': {
        if (!isOffscreenSender(sender, runtimeId, offscreenUrl)) {
          return false;
        }
        void jobManager.handleOffscreenError(rawMessage.jobId, rawMessage.error);
        return false;
      }

      case 'OFFSCREEN_IMAGE_RESULT': {
        if (!isOffscreenSender(sender, runtimeId, offscreenUrl)) {
          return false;
        }
        imageShelfManager.handleOffscreenImageResult(rawMessage);
        return false;
      }

      default:
        return false;
    }
  }
);
