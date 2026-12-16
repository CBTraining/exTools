const OFFSCREEN_DOCUMENT_PATH = 'offscreen/offscreen.html';

let creatingPromise: Promise<void> | null = null;

/**
 * Ensures the single MV3 offscreen document is alive before dispatching encoding work.
 */
export async function ensureOffscreenDocument(): Promise<void> {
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
      // Ignore race where an offscreen document already exists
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
