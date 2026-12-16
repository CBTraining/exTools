const OFFSCREEN_DOCUMENT_PATH = 'offscreen/offscreen.html';
const IDLE_CLOSE_DELAY_MS = 45_000;

let creatingPromise: Promise<void> | null = null;
let activeLeases = 0;
let idleCloseTimer: ReturnType<typeof setTimeout> | null = null;

function cancelIdleClose(): void {
  if (idleCloseTimer !== null) {
    clearTimeout(idleCloseTimer);
    idleCloseTimer = null;
  }
}

function scheduleIdleClose(): void {
  cancelIdleClose();
  if (activeLeases > 0) return;

  idleCloseTimer = setTimeout(() => {
    idleCloseTimer = null;
    if (activeLeases > 0) return;
    if (typeof chrome.offscreen?.closeDocument === 'function') {
      void chrome.offscreen.closeDocument().catch(() => {
        // Ignore if already closed
      });
    }
  }, IDLE_CLOSE_DELAY_MS);
}

/**
 * Acquires a reference lease so the offscreen document stays alive while
 * conversions or pending download blob URLs are active, then closes automatically when idle.
 */
export function acquireOffscreenLease(): () => void {
  activeLeases++;
  cancelIdleClose();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeLeases = Math.max(0, activeLeases - 1);
    if (activeLeases === 0) {
      scheduleIdleClose();
    }
  };
}

/**
 * Ensures the single MV3 offscreen document is alive before dispatching work.
 */
export async function ensureOffscreenDocument(): Promise<void> {
  cancelIdleClose();
  const offscreenUrl = chrome.runtime.getURL(OFFSCREEN_DOCUMENT_PATH);

  if (typeof chrome.runtime.getContexts === 'function') {
    const existing = await chrome.runtime.getContexts({
      contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
      documentUrls: [offscreenUrl],
    });
    if (existing.length > 0) {
      return;
    }
  }

  if (creatingPromise) {
    await creatingPromise;
    return;
  }

  creatingPromise = chrome.offscreen
    .createDocument({
      url: OFFSCREEN_DOCUMENT_PATH,
      reasons: [chrome.offscreen.Reason.BLOBS, chrome.offscreen.Reason.CLIPBOARD],
      justification:
        'Decode video frames to gif blobs, pre-convert copied images to png, and detect copied clipboard images.',
    })
    .catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('Only a single offscreen document')) {
        throw err;
      }
    })
    .finally(() => {
      creatingPromise = null;
    });

  await creatingPromise;
}
