/**
 * Security guards for MV3 message origin verification, URL validation,
 * credential scoping, MIME filtering, and safe download enforcement.
 */

export const MAX_FETCH_VIDEO_BYTES = 300 * 1024 * 1024; // 300 mb hard ceiling
export const MAX_FETCH_IMAGE_BYTES = 50 * 1024 * 1024; // 50 mb hard ceiling
export const MAX_INPAGE_BASE64_CHARS = 70 * 1024 * 1024; // ~52 mb binary ceiling
export const MODAL_TOKEN_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const SHELF_TOKEN_TTL_MS = 60 * 1000; // 60 seconds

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

export const MAX_CONCURRENT_GIF_JOBS = 2;
export const MAX_PENDING_MODALS = 20;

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

function isPrivateIpv4(host: string): boolean {
  const parts = host.split('.');
  if (parts.length !== 4) return false;
  const nums = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : -1));
  if (nums.some((n) => n < 0 || n > 255)) return false;
  const [a, b] = nums;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // Link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT RFC 6598
  return false;
}

/**
 * Detects loopback, link-local, RFC1918 private IPs, and local-network hostnames
 * to defend against public webpages triggering SSRF fetches to local services.
 */
export function isPrivateOrLocalHostname(rawHostname: string): boolean {
  const host = rawHostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  if (isPrivateIpv4(host)) return true;

  // IPv6 loopback, unspecified, link-local, unique-local, and IPv4-mapped addresses
  if (host.includes(':')) {
    if (host === '::1' || host === '::' || host === '0:0:0:0:0:0:0:1') return true;
    if (/^(fe[89ab]|fc|fd)/i.test(host)) return true;
    if (host.startsWith('::ffff:')) {
      const mapped = host.slice(7);
      if (isPrivateIpv4(mapped)) return true;
      // Hex form e.g. ::ffff:7f00:1 or ::ffff:c0a8:101
      const hexParts = mapped.split(':');
      if (hexParts.length === 2 && /^[0-9a-f]{1,4}$/i.test(hexParts[0]) && /^[0-9a-f]{1,4}$/i.test(hexParts[1])) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
        if (isPrivateIpv4(ipv4)) return true;
      }
    }
  }
  return false;
}

/**
 * Returns true when the originating page itself is served from a local or private host.
 */
export function isLocalPageOrigin(pageUrl?: string): boolean {
  if (!pageUrl) return false;
  try {
    const parsed = new URL(pageUrl);
    if (parsed.protocol === 'file:') return true;
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return isPrivateOrLocalHostname(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Verifies a fetch target is http(s) and blocks private/loopback targets unless
 * `allowPrivateNetwork` is explicitly permitted (when the originating page itself is local).
 */
export function isSafeFetchTarget(
  url?: string,
  allowPrivateNetwork = false
): url is string {
  if (!isSafeHttpUrl(url)) return false;
  if (allowPrivateNetwork) return true;
  try {
    const parsed = new URL(url);
    return !isPrivateOrLocalHostname(parsed.hostname);
  } catch {
    return false;
  }
}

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
 * Returns true only when two URLs share the exact same origin, limiting ambient cookie forwarding.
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
