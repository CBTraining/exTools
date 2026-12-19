import {
  isAllowedVideoContentType,
  isSameOriginUrl,
  MAX_INPAGE_BASE64_CHARS,
} from '../shared/security.js';
import { deriveGifFilename, derivePngFilename } from '../shared/storage.js';
import type { InPageFrameCaptureResponse } from '../shared/messages.js';
import type { GifConversionOptions, VideoTargetMetadata } from '../shared/types.js';

export interface VideoCandidateResult {
  video: HTMLVideoElement | null;
  isOverlayHit: boolean;
}

const activeCaptures = new Map<string, () => void>();

/**
 * Finds a <video> element under the pointer, even if hidden behind
 * transparent player controls/overlays (e.g., Twitter/X, Reddit, YouTube, custom players).
 */
export function findVideoAtPoint(
  clientX: number,
  clientY: number,
  directTarget: EventTarget | null
): VideoCandidateResult {
  if (directTarget instanceof HTMLVideoElement) {
    return { video: directTarget, isOverlayHit: false };
  }

  if (directTarget instanceof Element) {
    const closest = directTarget.closest('video');
    if (closest instanceof HTMLVideoElement) {
      return { video: closest, isOverlayHit: false };
    }
  }

  // Check stacking order under cursor
  const elements = document.elementsFromPoint(clientX, clientY);
  for (const el of elements) {
    if (el instanceof HTMLVideoElement) {
      return { video: el, isOverlayHit: true };
    }
  }

  // Fallback: check bounding rects of visible <video> elements (handles shadow roots / portals)
  const videos = Array.from(document.querySelectorAll('video'));
  let best: HTMLVideoElement | null = null;
  let bestArea = Infinity;

  for (const video of videos) {
    const rect = video.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) continue;
    if (
      clientX >= rect.left &&
      clientX <= rect.right &&
      clientY >= rect.top &&
      clientY <= rect.bottom
    ) {
      const area = rect.width * rect.height;
      if (area < bestArea) {
        bestArea = area;
        best = video;
      }
    }
  }

  return { video: best, isOverlayHit: best !== null };
}

function isUsableImageElement(el: Element | EventTarget | null): el is HTMLImageElement {
  if (!(el instanceof HTMLImageElement)) return false;
  const src = el.currentSrc || el.src;
  if (!src) return false;
  const rect = el.getBoundingClientRect();
  return rect.width >= 16 && rect.height >= 16;
}

/**
 * Finds an <img> element under the pointer, including images wrapped in <picture>
 * or covered by transparent click/lightbox overlays.
 */
export function findImageAtPoint(
  clientX: number,
  clientY: number,
  directTarget: EventTarget | null
): HTMLImageElement | null {
  if (isUsableImageElement(directTarget)) {
    return directTarget;
  }

  if (directTarget instanceof Element) {
    const picImg = directTarget.closest('picture')?.querySelector('img') ?? null;
    if (isUsableImageElement(picImg)) {
      return picImg;
    }
  }

  const elements = document.elementsFromPoint(clientX, clientY);
  for (const el of elements) {
    if (isUsableImageElement(el)) {
      return el;
    }
  }

  return null;
}

export function resolveVideoSrcUrl(
  video: HTMLVideoElement | null,
  fallbackSrcUrl?: string
): string | undefined {
  if (video) {
    if (video.currentSrc) return video.currentSrc;
    if (video.src) return video.src;
    const source = video.querySelector('source[src]');
    if (source) {
      const attr = source.getAttribute('src');
      if (attr) {
        try {
          return new URL(attr, document.baseURI).href;
        } catch {
          return attr;
        }
      }
    }
  }
  return fallbackSrcUrl;
}

function capturePreviewThumbnail(video: HTMLVideoElement): string | undefined {
  if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    return undefined;
  }
  try {
    const maxThumbW = 320;
    const scale = Math.min(1, maxThumbW / video.videoWidth);
    const w = Math.max(2, Math.round(video.videoWidth * scale));
    const h = Math.max(2, Math.round(video.videoHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(video, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.78);
  } catch {
    // Cross-origin tainted video canvas; safe to omit preview
    return undefined;
  }
}

export function extractVideoMetadata(
  video: HTMLVideoElement | null,
  fallbackSrcUrl?: string
): VideoTargetMetadata {
  const srcUrl = resolveVideoSrcUrl(video, fallbackSrcUrl);
  const pageUrl = window.location.href;

  if (!video) {
    return {
      found: Boolean(srcUrl),
      srcUrl,
      pageUrl,
      duration: 0,
      width: 640,
      height: 360,
      currentTime: 0,
      isBlob: Boolean(srcUrl?.startsWith('blob:')),
      suggestedFilename: deriveGifFilename(srcUrl, pageUrl),
    };
  }

  const duration =
    Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;

  return {
    found: true,
    srcUrl,
    pageUrl,
    duration,
    width: video.videoWidth || Math.round(video.clientWidth) || 640,
    height: video.videoHeight || Math.round(video.clientHeight) || 360,
    currentTime: Number.isFinite(video.currentTime) ? video.currentTime : 0,
    isBlob: Boolean(srcUrl?.startsWith('blob:')),
    posterUrl: video.poster || undefined,
    suggestedFilename: deriveGifFilename(srcUrl, pageUrl),
    previewDataUrl: capturePreviewThumbnail(video),
  };
}

/**
 * Grabs the exact current frame of a <video> element as a lossless PNG base64 string.
 * If the video is cross-origin tainted, returns `tainted: true` with `srcUrl` & `currentTime`
 * so the background worker can extract the frame safely in the offscreen document.
 */
export async function captureVideoFrameInPage(
  video: HTMLVideoElement | null,
  fallbackSrcUrl?: string
): Promise<InPageFrameCaptureResponse> {
  const srcUrl = resolveVideoSrcUrl(video, fallbackSrcUrl);
  const pageUrl = window.location.href;
  const currentTime =
    video && Number.isFinite(video.currentTime) ? Math.max(0, video.currentTime) : 0;
  const suggestedFilename = derivePngFilename(srcUrl, pageUrl).replace(
    /\.png$/i,
    `_frame_${Math.round(currentTime * 10)}ds.png`
  );

  if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    return {
      ok: false,
      srcUrl,
      currentTime,
      suggestedFilename,
      tainted: Boolean(srcUrl),
      error: 'Video frame is not ready yet.',
    };
  }

  try {
    const maxDim = 4096;
    const rawW = video.videoWidth;
    const rawH = video.videoHeight;
    const scale = Math.min(1, maxDim / Math.max(rawW, rawH));
    const width = Math.max(1, Math.round(rawW * scale));
    const height = Math.max(1, Math.round(rawH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { ok: false, srcUrl, currentTime, suggestedFilename, error: 'Canvas unavailable' };
    }
    ctx.drawImage(video, 0, 0, width, height);

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((out) => resolve(out), 'image/png')
    );
    canvas.width = 0;
    canvas.height = 0;

    if (!pngBlob) {
      return {
        ok: false,
        srcUrl,
        currentTime,
        suggestedFilename,
        tainted: true,
        error: 'Could not read frame pixels.',
      };
    }

    const pngBase64 = await blobToBase64(pngBlob);
    return {
      ok: true,
      pngBase64,
      width,
      height,
      srcUrl,
      currentTime,
      suggestedFilename,
    };
  } catch {
    return {
      ok: false,
      srcUrl,
      currentTime,
      suggestedFilename,
      tainted: true,
      error: 'Video canvas is cross-origin protected.',
    };
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read captured video bytes'));
    reader.readAsDataURL(blob);
  });
}

function getSupportedRecorderMimeType(): string {
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

export function cancelInPageCapture(jobId: string): void {
  const cancel = activeCaptures.get(jobId);
  if (cancel) {
    cancel();
    activeCaptures.delete(jobId);
  }
}

/**
 * In-page fallback capture for `blob:` / MediaSource / cookie-gated videos.
 * 1) First tries same-origin `fetch(srcUrl)` (instant for non-MSE Blob URLs).
 * 2) Otherwise records the requested clip segment via `video.captureStream()` + `MediaRecorder`.
 */
export async function captureVideoInPage(
  jobId: string,
  video: HTMLVideoElement | null,
  options: GifConversionOptions,
  fallbackSrcUrl?: string
): Promise<{ ok: boolean; mimeType?: string; base64Data?: string; error?: string }> {
  const srcUrl = resolveVideoSrcUrl(video, fallbackSrcUrl);

  // Attempt 1: Same-origin or blob: fetch (never send page cookies to cross-origin URLs)
  const canFetchInPage =
    Boolean(srcUrl) &&
    (srcUrl!.startsWith('blob:') || isSameOriginUrl(srcUrl, window.location.href));

  if (canFetchInPage && srcUrl) {
    try {
      const resp = await fetch(srcUrl, {
        credentials: srcUrl.startsWith('blob:') ? 'omit' : 'same-origin',
      });
      const contentType = resp.headers.get('content-type');
      if (resp.ok && isAllowedVideoContentType(contentType)) {
        const blob = await resp.blob();
        const maxBinaryBytes = Math.floor((MAX_INPAGE_BASE64_CHARS * 3) / 4);
        if (blob.size > 0 && blob.size <= maxBinaryBytes) {
          const base64Data = await blobToBase64(blob);
          return {
            ok: true,
            mimeType: blob.type || 'video/mp4',
            base64Data,
          };
        }
      }
    } catch {
      // Expected for MediaSource blob URLs; proceed to captureStream
    }
  }

  if (!video) {
    return {
      ok: false,
      error: 'Could not locate the video element on this page.',
    };
  }

  // Attempt 2: Record clip via captureStream() + MediaRecorder
  const captureFn =
    (video as HTMLVideoElement & { captureStream?: () => MediaStream; mozCaptureStream?: () => MediaStream })
      .captureStream ||
    (video as HTMLVideoElement & { mozCaptureStream?: () => MediaStream })
      .mozCaptureStream;

  if (typeof captureFn !== 'function' || typeof MediaRecorder === 'undefined') {
    return {
      ok: false,
      error: 'This browser or video stream does not allow in-page stream capture.',
    };
  }

  const origTime = video.currentTime;
  const origPaused = video.paused;
  const origMuted = video.muted;
  const origLoop = video.loop;

  const totalDur =
    Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
  const startSec = Math.max(0, Math.min(totalDur - 0.1, options.startTimeSec || 0));
  const endSec =
    options.endTimeSec && options.endTimeSec > startSec
      ? Math.min(totalDur, options.endTimeSec)
      : Math.min(totalDur, startSec + 30);
  const clipDurationMs = Math.max(300, Math.round((endSec - startSec) * 1000));

  let cancelled = false;
  let recorder: MediaRecorder | null = null;
  let stopTimer: number | null = null;

  const cleanupVideoState = () => {
    if (stopTimer !== null) {
      window.clearTimeout(stopTimer);
      stopTimer = null;
    }
    video.loop = origLoop;
    video.muted = origMuted;
    try {
      video.currentTime = origTime;
    } catch {
      // Ignore seek errors
    }
    if (origPaused) {
      video.pause();
    } else {
      void video.play().catch(() => {});
    }
  };

  try {
    video.loop = false;
    video.muted = true;
    video.currentTime = startSec;

    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(seekTimer);
        video.removeEventListener('seeked', done);
        resolve();
      };
      const seekTimer = window.setTimeout(done, 800);
      video.addEventListener('seeked', done, { once: true });
    });

    const stream = captureFn.call(video);
    const videoTracks = stream.getVideoTracks();
    const stopStreamTracks = () => {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore already stopped tracks
        }
      }
    };

    if (videoTracks.length === 0) {
      stopStreamTracks();
      cleanupVideoState();
      return {
        ok: false,
        error: 'Video stream has no capturable video track (possibly protected).',
      };
    }

    const videoOnlyStream = new MediaStream(videoTracks);
    const mimeType = getSupportedRecorderMimeType();
    recorder = mimeType
      ? new MediaRecorder(videoOnlyStream, { mimeType, videoBitsPerSecond: 4_000_000 })
      : new MediaRecorder(videoOnlyStream);

    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    const recordedPromise = new Promise<Blob>((resolve, reject) => {
      if (!recorder) {
        reject(new Error('Recorder unavailable'));
        return;
      }
      recorder.onstop = () => {
        if (cancelled) {
          reject(new Error('Capture cancelled'));
          return;
        }
        resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
      };
      recorder.onerror = () => reject(new Error('MediaRecorder failed while capturing video'));
    });

    activeCaptures.set(jobId, () => {
      cancelled = true;
      if (recorder && recorder.state !== 'inactive') {
        recorder.stop();
      }
      stopStreamTracks();
      cleanupVideoState();
    });

    recorder.start(250);
    await video.play();

    await new Promise<void>((resolve) => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        if (stopTimer !== null) {
          window.clearTimeout(stopTimer);
          stopTimer = null;
        }
        video.removeEventListener('ended', finish);
        if (recorder && recorder.state !== 'inactive') {
          recorder.stop();
        }
        resolve();
      };
      video.addEventListener('ended', finish, { once: true });
      stopTimer = window.setTimeout(finish, clipDurationMs + 120);
    });

    const recordedBlob = await recordedPromise;
    activeCaptures.delete(jobId);
    stopStreamTracks();
    cleanupVideoState();

    if (recordedBlob.size === 0) {
      return {
        ok: false,
        error: 'Captured video stream was empty (possibly protected).',
      };
    }

    const base64Data = await blobToBase64(recordedBlob);
    return {
      ok: true,
      mimeType: recordedBlob.type || 'video/webm',
      base64Data,
    };
  } catch (err) {
    activeCaptures.delete(jobId);
    cleanupVideoState();
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Unable to capture video from this page (may be protected).',
    };
  }
}
