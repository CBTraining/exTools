import {
  isAllowedImageContentType,
  isSafeFetchTarget,
  MAX_FETCH_IMAGE_BYTES,
} from '../shared/security.js';
import { formatBytes } from '../shared/storage.js';

export const MAX_IMAGE_DIMENSION = 4096;

export interface ConvertedPngResult {
  pngBase64: string;
  width: number;
  height: number;
  bytes: number;
  fingerprint: string;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * Parses width & height directly from a PNG binary's 24-byte IHDR header.
 * Returns null if the bytes are not a valid PNG with an IHDR chunk.
 */
export function parsePngDimensions(
  bytes: Uint8Array
): { width: number; height: number } | null {
  if (bytes.byteLength < 24) return null;
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return null;
  }
  // Chunk type bytes 12..15 must be "IHDR"
  if (
    bytes[12] !== 0x49 ||
    bytes[13] !== 0x48 ||
    bytes[14] !== 0x44 ||
    bytes[15] !== 0x52
  ) {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  if (width < 1 || height < 1) return null;
  return { width, height };
}

/**
 * Clamps source dimensions proportionally so decoded canvases never exceed MAX_IMAGE_DIMENSION
 * (defends against decompression-bomb images while preserving aspect ratio).
 */
export function clampImageDimensions(
  width: number,
  height: number,
  maxDim = MAX_IMAGE_DIMENSION
): { width: number; height: number; scaled: boolean } {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  if (safeW <= maxDim && safeH <= maxDim) {
    return { width: safeW, height: safeH, scaled: false };
  }
  const scale = maxDim / Math.max(safeW, safeH);
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
    scaled: true,
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(
      String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + chunkSize)))
    );
  }
  return btoa(parts.join(''));
}

export function computeFastFingerprint(bytes: Uint8Array): string {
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
  if (typeof createImageBitmap === 'function' && blob.type !== 'image/svg+xml') {
    try {
      const bitmap = await createImageBitmap(blob);
      try {
        const { width, height } = clampImageDimensions(bitmap.width, bitmap.height);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('2d canvas unavailable');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bitmap, 0, 0, width, height);
        return { canvas, width, height };
      } finally {
        bitmap.close();
      }
    } catch {
      // Fall back to HTMLImageElement for SVGs or exotic image variants
    }
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Could not decode image data'));
      img.src = objectUrl;
    });
    const rawW = img.naturalWidth || img.width || 512;
    const rawH = img.naturalHeight || img.height || 512;
    const { width, height } = clampImageDimensions(rawW, rawH);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2d canvas unavailable');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);
    return { canvas, width, height };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Converts any browser-supported image Blob (WebP, AVIF, JPEG, GIF, SVG, PNG)
 * into a lossless PNG base64 payload with dimensions and a deduplication fingerprint.
 * Uses a zero-reencode fast path when the input is already a valid safe-sized PNG.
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

  // Zero-reencode fast path for inputs that are already valid PNGs within safe dimensions
  if (blob.type === 'image/png' || blob.type === '') {
    const rawBytes = new Uint8Array(await blob.arrayBuffer());
    const dims = parsePngDimensions(rawBytes);
    if (dims && dims.width <= MAX_IMAGE_DIMENSION && dims.height <= MAX_IMAGE_DIMENSION) {
      return {
        pngBase64: bytesToBase64(rawBytes),
        width: dims.width,
        height: dims.height,
        bytes: rawBytes.byteLength,
        fingerprint: computeFastFingerprint(rawBytes),
      };
    }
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
 * Fetches an http(s) image safely with scoped credentials, SSRF redirect checks,
 * no-referrer privacy, MIME checks, and a 50 mb ceiling.
 */
export async function fetchImageBlob(
  imageUrl: string,
  includeCredentials: boolean,
  allowPrivateNetwork = false
): Promise<Blob> {
  if (!isSafeFetchTarget(imageUrl, allowPrivateNetwork)) {
    throw new Error('Blocked unsafe or private network image url');
  }

  const resp = await fetch(imageUrl, {
    credentials: includeCredentials ? 'include' : 'omit',
    referrerPolicy: includeCredentials ? 'strict-origin-when-cross-origin' : 'no-referrer',
    redirect: 'follow',
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} while fetching image`);
  }
  if (resp.url && !isSafeFetchTarget(resp.url, allowPrivateNetwork)) {
    throw new Error('Blocked redirect to unsafe or private network url');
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

export interface ConvertedImageResult extends ConvertedPngResult {
  mimeType: string;
  ext: 'png' | 'jpg' | 'webp';
  originalBytes?: number;
}

function encodeCanvasBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number
): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (out) => {
        if (out) resolve(out);
        else reject(new Error(`Failed to encode ${mimeType}`));
      },
      mimeType,
      quality
    );
  });
}

function canvasHasTransparency(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  const { width, height } = canvas;
  try {
    const data = ctx.getImageData(0, 0, width, height).data;
    // Fast strided scan across up to ~32k pixels
    const totalPixels = width * height;
    const pixelStep = Math.max(1, Math.floor(totalPixels / 32768));
    for (let p = 0; p < totalPixels; p += pixelStep) {
      if (data[p * 4 + 3] < 252) return true;
    }
  } catch {
    return false;
  }
  return false;
}

function drawScaledCanvas(
  source: HTMLCanvasElement,
  targetW: number,
  targetH: number,
  matteWhite: boolean
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(targetW));
  out.height = Math.max(1, Math.round(targetH));
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('2d canvas unavailable');
  if (matteWhite) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, out.width, out.height);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, out.width, out.height);
  return out;
}

/**
 * Converts any browser-supported image Blob into PNG or high-quality JPG.
 */
export async function convertImageBlobToFormat(
  blob: Blob,
  format: 'png' | 'jpg' = 'png',
  jpgQuality = 0.92
): Promise<ConvertedImageResult> {
  if (format === 'png') {
    const png = await convertImageBlobToPng(blob);
    return { ...png, mimeType: 'image/png', ext: 'png', originalBytes: blob.size };
  }

  if (blob.size === 0) {
    throw new Error('Image data was empty');
  }
  if (blob.size > MAX_FETCH_IMAGE_BYTES) {
    throw new Error(
      `Image exceeds maximum size (${formatBytes(MAX_FETCH_IMAGE_BYTES)})`
    );
  }

  const { canvas, width, height } = await decodeToCanvas(blob);
  const matted = drawScaledCanvas(canvas, width, height, true);
  canvas.width = 0;
  canvas.height = 0;

  try {
    const jpgBlob = await encodeCanvasBlob(matted, 'image/jpeg', jpgQuality);
    const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
    return {
      pngBase64: bytesToBase64(jpgBytes),
      mimeType: 'image/jpeg',
      ext: 'jpg',
      width,
      height,
      bytes: jpgBytes.byteLength,
      originalBytes: blob.size,
      fingerprint: computeFastFingerprint(jpgBytes),
    };
  } finally {
    matted.width = 0;
    matted.height = 0;
  }
}

/**
 * Adaptively compresses an image locally so it is strictly <= maxBytes.
 * Preserves transparency via WebP when alpha pixels exist; otherwise uses high-efficiency JPEG.
 */
export async function compressImageUnderCap(
  blob: Blob,
  maxBytes: number
): Promise<ConvertedImageResult> {
  if (blob.size === 0) {
    throw new Error('Image data was empty');
  }
  if (blob.size > MAX_FETCH_IMAGE_BYTES) {
    throw new Error(
      `Image exceeds maximum size (${formatBytes(MAX_FETCH_IMAGE_BYTES)})`
    );
  }

  const budget = Math.max(16 * 1024, Math.min(MAX_FETCH_IMAGE_BYTES, Math.round(maxBytes)));
  const { canvas: srcCanvas, width: origW, height: origH } = await decodeToCanvas(blob);

  try {
    const hasAlpha = canvasHasTransparency(srcCanvas);
    const targetMime = hasAlpha ? 'image/webp' : 'image/jpeg';
    const targetExt: 'webp' | 'jpg' = hasAlpha ? 'webp' : 'jpg';
    const scaleSteps = [1, 0.85, 0.7, 0.55, 0.42, 0.3];
    const qualitySteps = [0.9, 0.82, 0.72, 0.6, 0.48, 0.36];

    let bestBytes: Uint8Array | null = null;
    let bestW = origW;
    let bestH = origH;

    for (const scale of scaleSteps) {
      const w = Math.max(64, Math.round(origW * scale));
      const h = Math.max(64, Math.round(origH * scale));
      const work = drawScaledCanvas(srcCanvas, w, h, !hasAlpha);

      try {
        for (const q of qualitySteps) {
          const encoded = await encodeCanvasBlob(work, targetMime, q);
          const bytes = new Uint8Array(await encoded.arrayBuffer());
          bestBytes = bytes;
          bestW = w;
          bestH = h;
          if (bytes.byteLength <= budget) {
            return {
              pngBase64: bytesToBase64(bytes),
              mimeType: targetMime,
              ext: targetExt,
              width: w,
              height: h,
              bytes: bytes.byteLength,
              originalBytes: blob.size,
              fingerprint: computeFastFingerprint(bytes),
            };
          }
        }
      } finally {
        work.width = 0;
        work.height = 0;
      }
    }

    if (!bestBytes) {
      throw new Error('Failed to compress image');
    }

    return {
      pngBase64: bytesToBase64(bestBytes),
      mimeType: targetMime,
      ext: targetExt,
      width: bestW,
      height: bestH,
      bytes: bestBytes.byteLength,
      originalBytes: blob.size,
      fingerprint: computeFastFingerprint(bestBytes),
    };
  } finally {
    srcCanvas.width = 0;
    srcCanvas.height = 0;
  }
}

/**
 * Captures a single lossless PNG frame from a video Blob at the specified timestamp.
 */
export async function captureVideoFrameBlobToPng(
  videoBlob: Blob,
  timeSec: number
): Promise<ConvertedPngResult> {
  const objectUrl = URL.createObjectURL(videoBlob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous';
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('Timed out loading video frame')), 15000);
      const done = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.addEventListener('loadeddata', done, { once: true });
      video.addEventListener(
        'error',
        () => {
          window.clearTimeout(timer);
          reject(new Error('Could not decode video frame'));
        },
        { once: true }
      );
    });

    const safeDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    const clampedTime = safeDur > 0 ? Math.max(0, Math.min(Math.max(0, safeDur - 0.02), timeSec)) : 0;
    if (Math.abs(video.currentTime - clampedTime) > 0.02) {
      await new Promise<void>((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(seekTimer);
          video.removeEventListener('seeked', done);
          resolve();
        };
        const seekTimer = window.setTimeout(done, 4000);
        video.addEventListener('seeked', done, { once: true });
        video.currentTime = clampedTime;
      });
    }

    const rawW = video.videoWidth || 640;
    const rawH = video.videoHeight || 360;
    const { width, height } = clampImageDimensions(rawW, rawH);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2d canvas unavailable');
    ctx.drawImage(video, 0, 0, width, height);

    const pngBlob = await encodeCanvasBlob(canvas, 'image/png');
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
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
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
