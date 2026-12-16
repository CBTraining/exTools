/**
 * Security guards for MV3 message origin verification, URL validation,
 * credential scoping, MIME filtering, and safe download enforcement.
 */

export const MAX_FETCH_VIDEO_BYTES = 300 * 1024 * 1024; // 300 mb hard ceiling
export const MAX_FETCH_IMAGE_BYTES = 50 * 1024 * 1024; // 50 mb hard ceiling
export const MAX_INPAGE_BASE64_CHARS = 70 * 1024 * 1024; // ~52 mb binary ceiling
export const MODAL_TOKEN_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const SHELF_TOKEN_TTL_MS = 5 * 60 * 1000; // 5 minutes

export function isExtensionOwnSender(
  sender: chrome.runtime.MessageSender,
  runtimeId: string
): boolean {
  return sender.id === runtimeId;
}

export function isOffscreenSender(
  sender: chrome.runtime.MessageSender,
  runtimeId: string,
  offscreenUrl: string
): boolean {
  return (
    sender.id === runtimeId &&
    sender.tab === undefined &&
    sender.url === offscreenUrl
  );
}

export function isPopupSender(
  sender: chrome.runtime.MessageSender,
  runtimeId: string,
  popupPrefix: string
): boolean {
  if (sender.id !== runtimeId || typeof sender.url !== 'string') {
    return false;
  }
  if (!sender.url.startsWith(popupPrefix)) {
    return false;
  }
  const expectedOrigin = new URL(popupPrefix).origin;
  if (sender.origin !== undefined && sender.origin !== expectedOrigin) {
    return false;
  }
  return true;
}

export function isBackgroundSender(
  sender: chrome.runtime.MessageSender,
  runtimeId: string,
  extensionOriginPrefix: string
): boolean {
  if (sender.id !== runtimeId || sender.tab !== undefined) return false;
  return (
    sender.url === undefined || sender.url.startsWith(extensionOriginPrefix)
  );
}

/**
 * Only allows http: or https: URLs for offscreen fetch (blocks file:, chrome:, javascript:, data:).
 */
export function isSafeHttpVideoUrl(url?: string): url is string {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const isSafeHttpUrl = isSafeHttpVideoUrl;

/**
 * Verifies that a download URL is strictly a blob URL minted by our own extension origin.
 */
export function isExtensionOwnedBlobUrl(
  url: string,
  extensionOrigin: string
): boolean {
  if (typeof url !== 'string') return false;
  const expectedPrefix = `blob:${extensionOrigin}/`;
  return url.startsWith(expectedPrefix);
}

/**
 * Returns true only when two URLs share the exact same origin — limiting ambient cookie forwarding.
 */
export function isSameOriginUrl(urlA?: string, urlB?: string): boolean {
  if (!urlA || !urlB) return false;
  try {
    const a = new URL(urlA);
    const b = new URL(urlB);
    return a.origin !== 'null' && a.origin === b.origin;
  } catch {
    return false;
  }
}

/**
 * Checks whether an HTTP Content-Type header is plausible for video media
 * and rejects active document types (HTML, SVG, JS, JSON, XML).
 */
export function isAllowedVideoContentType(contentTypeHeader: string | null): boolean {
  if (!contentTypeHeader) return true;
  const mime = contentTypeHeader.split(';')[0].trim().toLowerCase();
  if (!mime) return true;
  if (mime.startsWith('video/')) return true;
  if (
    mime === 'application/octet-stream' ||
    mime === 'binary/octet-stream' ||
    mime === 'application/mp4' ||
    mime === 'application/ogg'
  ) {
    return true;
  }
  return false;
}

/**
 * Checks whether an HTTP Content-Type header is plausible for raster/vector image media
 * and rejects HTML/JS/JSON document responses.
 */
export function isAllowedImageContentType(contentTypeHeader: string | null): boolean {
  if (!contentTypeHeader) return true;
  const mime = contentTypeHeader.split(';')[0].trim().toLowerCase();
  if (!mime) return true;
  if (mime.startsWith('image/')) return true;
  if (mime === 'application/octet-stream' || mime === 'binary/octet-stream') {
    return true;
  }
  return false;
}
