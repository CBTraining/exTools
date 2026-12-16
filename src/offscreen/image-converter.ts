import {
  isAllowedImageContentType,
  isSafeHttpUrl,
  MAX_FETCH_IMAGE_BYTES,
} from '../shared/security.js';
import { formatBytes } from '../shared/storage.js';

export interface ConvertedPngResult {
  pngBase64: string;
  width: number;
  height: number;
  bytes: number;
  fingerprint: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  // Chunked conversion avoids call-stack limits on multi-megabyte images
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(
      String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + chunkSize)))
    );
  }
  return btoa(parts.join(''));
}

function computeFastFingerprint(bytes: Uint8Array): string {
  // Fast sampled FNV-1a 64-bit-ish pair over length + head/mid/tail bytes
  let h1 = 0x811c9dc5 ^ bytes.length;
  let h2 = 0x01000193 ^ bytes.length;
  const step = Math.max(1, Math.floor(bytes.length / 2048));
  for (let i = 0; i < bytes.length; i += step) {
    const b = bytes[i];
    h1 = Math.imul(h1 ^ b, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (b + (i & 255)), 0x85ebca6b) >>> 0;
  }
  return `${bytes.length.toString(36)}_${h1.toString(36)}_${h2.toString(36)}`;
}

async function decodeToCanvas(
  blob: Blob
): Promise<{ canvas: HTMLCanvasElement; width: number; height: number }> {
  // Fast path: createImageBitmap handles WebP, AVIF, JPEG, PNG, GIF, BMP on GPU/native decoders
  if (typeof createImageBitmap === 'function' && blob.type !== 'image/svg+xml') {
    try {
      const bitmap = await createImageBitmap(blob);
      try {
        const width = Math.max(1, bitmap.width);
        const height = Math.max(1, bitmap.height);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('2d canvas unavailable');
        ctx.drawImage(bitmap, 0, 0);
        return { canvas, width, height };
      } finally {
        bitmap.close();
      }
    } catch {
      // Fall back to HTMLImageElement (needed for SVGs or exotic image variants)
    }
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Could not decode image data'));
      img.src = objectUrl;
    });
    const width = Math.max(1, img.naturalWidth || img.width || 512);
    const height = Math.max(1, img.naturalHeight || img.height || 512);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2d canvas unavailable');
    ctx.drawImage(img, 0, 0, width, height);
    return { canvas, width, height };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Converts any browser-supported image Blob (WebP, AVIF, JPEG, GIF, SVG, PNG)
 * into a lossless PNG base64 payload with dimensions and a deduplication fingerprint.
 */
export async function convertImageBlobToPng(blob: Blob): Promise<ConvertedPngResult> {
  if (blob.size === 0) {
    throw new Error('Image data was empty');
  }
  if (blob.size > MAX_FETCH_IMAGE_BYTES) {
    throw new Error(
      `Image exceeds maximum size (${formatBytes(MAX_FETCH_IMAGE_BYTES)})`
    );
  }

  const { canvas, width, height } = await decodeToCanvas(blob);

  const pngBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((out) => {
      if (out) resolve(out);
      else reject(new Error('Failed to encode png'));
    }, 'image/png');
  });

  canvas.width = 0;
  canvas.height = 0;

  const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
  return {
    pngBase64: bytesToBase64(pngBytes),
    width,
    height,
    bytes: pngBytes.byteLength,
    fingerprint: computeFastFingerprint(pngBytes),
  };
}

/**
 * Fetches an http(s) image safely with scoped credentials, MIME checks, and a 50 mb ceiling.
 */
export async function fetchImageBlob(
  imageUrl: string,
  includeCredentials: boolean
): Promise<Blob> {
  if (!isSafeHttpUrl(imageUrl)) {
    throw new Error('Unsupported image url protocol');
  }

  const resp = await fetch(imageUrl, {
    credentials: includeCredentials ? 'include' : 'omit',
    redirect: 'follow',
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} while fetching image`);
  }

  const contentType = resp.headers.get('content-type');
  if (!isAllowedImageContentType(contentType)) {
    throw new Error(`Refused non-image content type (${contentType})`);
  }

  const lenHeader = resp.headers.get('content-length');
  if (lenHeader) {
    const declared = Number(lenHeader);
    if (Number.isFinite(declared) && declared > MAX_FETCH_IMAGE_BYTES) {
      throw new Error(
        `Image exceeds maximum size (${formatBytes(MAX_FETCH_IMAGE_BYTES)})`
      );
    }
  }

  if (!resp.body) {
    const blob = await resp.blob();
    if (blob.size > MAX_FETCH_IMAGE_BYTES) {
      throw new Error(
        `Image exceeds maximum size (${formatBytes(MAX_FETCH_IMAGE_BYTES)})`
      );
    }
    return blob;
  }

  const reader = resp.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > MAX_FETCH_IMAGE_BYTES) {
        await reader.cancel();
        throw new Error(
          `Image exceeds maximum size (${formatBytes(MAX_FETCH_IMAGE_BYTES)})`
        );
      }
      chunks.push(new Uint8Array(value));
    }
  }

  const mime =
    contentType && contentType.toLowerCase().startsWith('image/')
      ? contentType.split(';')[0].trim()
      : 'image/png';
  return new Blob(chunks, { type: mime });
}

/**
 * Reads an image from the system clipboard inside the MV3 offscreen document
 * using `execCommand('paste')` (authorized by `clipboardRead` + `Reason.CLIPBOARD`,
 * with zero per-site permission prompts).
 */
export async function readClipboardImageAsPng(): Promise<ConvertedPngResult | null> {
  const pasteTarget = document.createElement('div');
  pasteTarget.contentEditable = 'true';
  pasteTarget.style.position = 'fixed';
  pasteTarget.style.opacity = '0';
  pasteTarget.style.pointerEvents = 'none';
  document.body.appendChild(pasteTarget);

  let capturedFile: File | null = null;
  const onPaste = (event: ClipboardEvent) => {
    const items = event.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file && file.size > 0) {
          capturedFile = file;
          break;
        }
      }
    }
    event.preventDefault();
  };

  document.addEventListener('paste', onPaste, true);
  try {
    pasteTarget.focus();
    document.execCommand('paste');
  } finally {
    document.removeEventListener('paste', onPaste, true);
    pasteTarget.remove();
  }

  if (!capturedFile) {
    return null;
  }

  return await convertImageBlobToPng(capturedFile);
}
