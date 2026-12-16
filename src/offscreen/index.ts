import type { BackgroundMessage, OffscreenMessage } from '../shared/messages.js';
import {
  isAllowedVideoContentType,
  isBackgroundSender,
  isExtensionOwnedBlobUrl,
  isSafeFetchTarget,
  MAX_FETCH_VIDEO_BYTES,
  MAX_INPAGE_BASE64_CHARS,
} from '../shared/security.js';
import { formatBytes } from '../shared/storage.js';
import type { GifConversionOptions, JobProgressUpdate } from '../shared/types.js';
import { JobCancelledError } from './gif-encoder.js';
import {
  captureVideoFrameBlobToPng,
  compressImageUnderCap,
  convertImageBlobToFormat,
  fetchImageBlob,
  readClipboardImageAsPng,
} from './image-converter.js';
import { convertVideoBlobToGif } from './video-converter.js';

const STREAM_INACTIVITY_TTL_MS = 60_000;
const CANCEL_TOKEN_TTL_MS = 60_000;
const BLOB_URL_SAFETY_TTL_MS = 5 * 60_000;

const cancelledJobs = new Map<string, ReturnType<typeof setTimeout>>();
const activeFetchControllers = new Map<string, AbortController>();
const blobUrlTimers = new Map<string, ReturnType<typeof setTimeout>>();

interface IncomingVideoStream {
  mimeType: string;
  options: GifConversionOptions;
  chunks: Uint8Array<ArrayBuffer>[];
  receivedBytes: number;
  inactivityTimer: ReturnType<typeof setTimeout>;
}

const incomingVideoStreams = new Map<string, IncomingVideoStream>();

function markJobCancelled(jobId: string): void {
  const existing = cancelledJobs.get(jobId);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    cancelledJobs.delete(jobId);
  }, CANCEL_TOKEN_TTL_MS);
  cancelledJobs.set(jobId, timer);
}

function clearJobCancelled(jobId: string): void {
  const timer = cancelledJobs.get(jobId);
  if (timer) {
    clearTimeout(timer);
    cancelledJobs.delete(jobId);
  }
}

function clearIncomingStream(jobId: string): IncomingVideoStream | undefined {
  const stream = incomingVideoStreams.get(jobId);
  if (stream) {
    clearTimeout(stream.inactivityTimer);
    incomingVideoStreams.delete(jobId);
  }
  return stream;
}

function createTrackedBlobUrl(blob: Blob): string {
  const url = URL.createObjectURL(blob);
  const timer = setTimeout(() => {
    blobUrlTimers.delete(url);
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore already-revoked URLs
    }
  }, BLOB_URL_SAFETY_TTL_MS);
  blobUrlTimers.set(url, timer);
  return url;
}

function revokeTrackedBlobUrl(url: string): void {
  const timer = blobUrlTimers.get(url);
  if (timer) {
    clearTimeout(timer);
    blobUrlTimers.delete(url);
  }
  try {
    URL.revokeObjectURL(url);
  } catch {
    // Ignore already-revoked URLs
  }
}

function base64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function sendToBackground(msg: BackgroundMessage): void {
  chrome.runtime.sendMessage(msg).catch(() => {
    // Background may temporarily cycle; ignore benign channel errors
  });
}

function emitProgress(update: JobProgressUpdate): void {
  sendToBackground({
    type: 'OFFSCREEN_JOB_PROGRESS',
    update,
  });
}

function base64ToBlob(base64: string, mimeType: string, fallbackMime = 'video/webm'): Blob {
  if (base64.length > MAX_INPAGE_BASE64_CHARS) {
    throw new Error('Captured media exceeds maximum safe memory limit.');
  }
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const safeMime =
    mimeType && (mimeType.startsWith('video/') || mimeType.startsWith('image/'))
      ? mimeType
      : fallbackMime;
  return new Blob([bytes], { type: safeMime });
}

async function runConversionJob(
  jobId: string,
  getBlob: () => Promise<Blob>,
  options: GifConversionOptions
): Promise<void> {
  const isCancelled = () => cancelledJobs.has(jobId);

  try {
    const blob = await getBlob();
    if (isCancelled()) throw new JobCancelledError();

    const result = await convertVideoBlobToGif(
      jobId,
      blob,
      options,
      isCancelled,
      emitProgress
    );

    if (isCancelled()) throw new JobCancelledError();

    const gifBlob = new Blob([new Uint8Array(result.gifBytes)], { type: 'image/gif' });
    const downloadUrl = createTrackedBlobUrl(gifBlob);

    sendToBackground({
      type: 'OFFSCREEN_JOB_COMPLETE',
      jobId,
      downloadUrl,
      filename: options.filename,
      bytes: result.gifBytes.byteLength,
      width: result.width,
      height: result.height,
      fps: result.fps,
      frames: result.frames,
      cappedToMb: options.maxBytes
        ? Math.round((options.maxBytes / (1024 * 1024)) * 10) / 10
        : undefined,
    });
  } catch (err) {
    if (err instanceof JobCancelledError || cancelledJobs.has(jobId)) {
      emitProgress({
        jobId,
        phase: 'cancelled',
        percent: 0,
        label: 'Conversion cancelled',
      });
    } else {
      const message =
        err instanceof Error ? err.message : 'Unexpected gif conversion error';
      sendToBackground({
        type: 'OFFSCREEN_JOB_ERROR',
        jobId,
        error: message,
      });
    }
  } finally {
    clearJobCancelled(jobId);
    activeFetchControllers.delete(jobId);
  }
}

async function fetchVideoBlob(
  jobId: string,
  videoUrl: string,
  includeCredentials: boolean,
  allowPrivateNetwork = false
): Promise<Blob> {
  if (!isSafeFetchTarget(videoUrl, allowPrivateNetwork)) {
    throw new Error('Blocked unsafe or private network video url.');
  }

  emitProgress({
    jobId,
    phase: 'fetching',
    percent: 5,
    label: 'Downloading video source...',
  });

  const controller = new AbortController();
  activeFetchControllers.set(jobId, controller);

  const response = await fetch(videoUrl, {
    credentials: includeCredentials ? 'include' : 'omit',
    referrerPolicy: includeCredentials ? 'strict-origin-when-cross-origin' : 'no-referrer',
    redirect: 'follow',
    signal: controller.signal,
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} while fetching video`);
  }

  if (response.url && !isSafeFetchTarget(response.url, allowPrivateNetwork)) {
    controller.abort();
    throw new Error('Blocked redirect to unsafe or private network url.');
  }

  const contentType = response.headers.get('content-type');
  if (!isAllowedVideoContentType(contentType)) {
    controller.abort();
    throw new Error(`Refused non-video content type (${contentType}).`);
  }

  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredBytes = Number(contentLengthHeader);
    if (Number.isFinite(declaredBytes) && declaredBytes > MAX_FETCH_VIDEO_BYTES) {
      controller.abort();
      throw new Error(
        `Video exceeds maximum allowed size (${formatBytes(MAX_FETCH_VIDEO_BYTES)}).`
      );
    }
  }

  if (!response.body) {
    const blob = await response.blob();
    if (blob.size === 0) throw new Error('Video source returned empty data');
    if (blob.size > MAX_FETCH_VIDEO_BYTES) {
      throw new Error(
        `Video exceeds maximum allowed size (${formatBytes(MAX_FETCH_VIDEO_BYTES)}).`
      );
    }
    return blob;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let totalBytes = 0;

  while (true) {
    if (cancelledJobs.has(jobId)) {
      await reader.cancel();
      throw new JobCancelledError();
    }
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      totalBytes += value.byteLength;
      if (totalBytes > MAX_FETCH_VIDEO_BYTES) {
        await reader.cancel();
        throw new Error(
          `Video exceeds maximum allowed size (${formatBytes(MAX_FETCH_VIDEO_BYTES)}).`
        );
      }
      chunks.push(new Uint8Array(value));
    }
  }

  if (totalBytes === 0) {
    throw new Error('Video source returned empty data');
  }

  const safeMime =
    contentType && contentType.toLowerCase().startsWith('video/')
      ? contentType.split(';')[0].trim()
      : 'video/mp4';
  return new Blob(chunks, { type: safeMime });
}

chrome.runtime.onMessage.addListener(
  (
    rawMessage: OffscreenMessage,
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
      case 'OFFSCREEN_CONVERT_VIDEO_URL': {
        const { jobId, videoUrl, includeCredentials, allowPrivateNetwork, options } = rawMessage;
        void runConversionJob(
          jobId,
          () =>
            fetchVideoBlob(
              jobId,
              videoUrl,
              Boolean(includeCredentials),
              Boolean(allowPrivateNetwork)
            ),
          options
        );
        return false;
      }

      case 'OFFSCREEN_CONVERT_VIDEO_BASE64': {
        const { jobId, mimeType, base64Data, options } = rawMessage;
        void runConversionJob(
          jobId,
          async () => base64ToBlob(base64Data, mimeType, 'video/webm'),
          options
        );
        return false;
      }

      case 'OFFSCREEN_STREAM_VIDEO_START': {
        const { jobId, mimeType, totalBytes, options } = rawMessage;
        if (totalBytes > MAX_FETCH_VIDEO_BYTES) {
          sendToBackground({
            type: 'OFFSCREEN_JOB_ERROR',
            jobId,
            error: `Video exceeds maximum allowed size (${formatBytes(MAX_FETCH_VIDEO_BYTES)}).`,
          });
          return false;
        }
        clearIncomingStream(jobId);
        const inactivityTimer = setTimeout(() => {
          incomingVideoStreams.delete(jobId);
        }, STREAM_INACTIVITY_TTL_MS);
        incomingVideoStreams.set(jobId, {
          mimeType: mimeType && mimeType.startsWith('video/') ? mimeType : 'video/mp4',
          options,
          chunks: [],
          receivedBytes: 0,
          inactivityTimer,
        });
        return false;
      }

      case 'OFFSCREEN_STREAM_VIDEO_CHUNK': {
        const stream = incomingVideoStreams.get(rawMessage.jobId);
        if (!stream || cancelledJobs.has(rawMessage.jobId)) {
          clearIncomingStream(rawMessage.jobId);
          return false;
        }
        clearTimeout(stream.inactivityTimer);
        stream.inactivityTimer = setTimeout(() => {
          incomingVideoStreams.delete(rawMessage.jobId);
        }, STREAM_INACTIVITY_TTL_MS);
        try {
          const bytes = base64ToUint8Array(rawMessage.base64Chunk);
          stream.receivedBytes += bytes.byteLength;
          if (stream.receivedBytes > MAX_FETCH_VIDEO_BYTES) {
            clearIncomingStream(rawMessage.jobId);
            sendToBackground({
              type: 'OFFSCREEN_JOB_ERROR',
              jobId: rawMessage.jobId,
              error: `Video exceeds maximum allowed size (${formatBytes(MAX_FETCH_VIDEO_BYTES)}).`,
            });
            return false;
          }
          stream.chunks.push(bytes);
        } catch (err) {
          clearIncomingStream(rawMessage.jobId);
          sendToBackground({
            type: 'OFFSCREEN_JOB_ERROR',
            jobId: rawMessage.jobId,
            error: err instanceof Error ? err.message : 'Failed to decode dropped video chunk',
          });
        }
        return false;
      }

      case 'OFFSCREEN_STREAM_VIDEO_END': {
        const stream = clearIncomingStream(rawMessage.jobId);
        if (!stream || cancelledJobs.has(rawMessage.jobId)) {
          return false;
        }
        const blob = new Blob(stream.chunks, { type: stream.mimeType });
        stream.chunks.length = 0;
        void runConversionJob(rawMessage.jobId, async () => blob, stream.options);
        return false;
      }

      case 'OFFSCREEN_CONVERT_IMAGE_URL': {
        const { requestId, imageUrl, includeCredentials, allowPrivateNetwork, format } = rawMessage;
        void (async () => {
          try {
            const blob = await fetchImageBlob(
              imageUrl,
              Boolean(includeCredentials),
              Boolean(allowPrivateNetwork)
            );
            const res = await convertImageBlobToFormat(blob, format ?? 'png');
            sendToBackground({
              type: 'OFFSCREEN_IMAGE_RESULT',
              requestId,
              ok: true,
              ...res,
            });
          } catch (err) {
            sendToBackground({
              type: 'OFFSCREEN_IMAGE_RESULT',
              requestId,
              ok: false,
              error: err instanceof Error ? err.message : 'Image conversion failed',
            });
          }
        })();
        return false;
      }

      case 'OFFSCREEN_CONVERT_IMAGE_BASE64': {
        const { requestId, mimeType, base64Data, format } = rawMessage;
        void (async () => {
          try {
            const blob = base64ToBlob(base64Data, mimeType, 'image/png');
            const res = await convertImageBlobToFormat(blob, format ?? 'png');
            sendToBackground({
              type: 'OFFSCREEN_IMAGE_RESULT',
              requestId,
              ok: true,
              ...res,
            });
          } catch (err) {
            sendToBackground({
              type: 'OFFSCREEN_IMAGE_RESULT',
              requestId,
              ok: false,
              error: err instanceof Error ? err.message : 'Image conversion failed',
            });
          }
        })();
        return false;
      }

      case 'OFFSCREEN_COMPRESS_IMAGE_BASE64': {
        const { requestId, mimeType, base64Data, maxBytes } = rawMessage;
        void (async () => {
          try {
            const blob = base64ToBlob(base64Data, mimeType, 'image/png');
            const res = await compressImageUnderCap(blob, maxBytes);
            sendToBackground({
              type: 'OFFSCREEN_IMAGE_RESULT',
              requestId,
              ok: true,
              ...res,
            });
          } catch (err) {
            sendToBackground({
              type: 'OFFSCREEN_IMAGE_RESULT',
              requestId,
              ok: false,
              error: err instanceof Error ? err.message : 'Image compression failed',
            });
          }
        })();
        return false;
      }

      case 'OFFSCREEN_CAPTURE_VIDEO_FRAME': {
        const { requestId, videoUrl, includeCredentials, allowPrivateNetwork, timeSec } = rawMessage;
        void (async () => {
          try {
            const videoBlob = await fetchVideoBlob(
              requestId,
              videoUrl,
              Boolean(includeCredentials),
              Boolean(allowPrivateNetwork)
            );
            const res = await captureVideoFrameBlobToPng(videoBlob, Number(timeSec) || 0);
            sendToBackground({
              type: 'OFFSCREEN_IMAGE_RESULT',
              requestId,
              ok: true,
              ...res,
              mimeType: 'image/png',
              ext: 'png',
            });
          } catch (err) {
            sendToBackground({
              type: 'OFFSCREEN_IMAGE_RESULT',
              requestId,
              ok: false,
              error: err instanceof Error ? err.message : 'Video frame capture failed',
            });
          } finally {
            clearJobCancelled(requestId);
            activeFetchControllers.delete(requestId);
          }
        })();
        return false;
      }

      case 'OFFSCREEN_READ_CLIPBOARD_IMAGE': {
        const { requestId } = rawMessage;
        void (async () => {
          try {
            const res = await readClipboardImageAsPng();
            if (!res) {
              sendToBackground({
                type: 'OFFSCREEN_IMAGE_RESULT',
                requestId,
                ok: false,
                error: 'No image in clipboard',
              });
              return;
            }
            sendToBackground({
              type: 'OFFSCREEN_IMAGE_RESULT',
              requestId,
              ok: true,
              ...res,
            });
          } catch (err) {
            sendToBackground({
              type: 'OFFSCREEN_IMAGE_RESULT',
              requestId,
              ok: false,
              error: err instanceof Error ? err.message : 'Clipboard read failed',
            });
          }
        })();
        return false;
      }

      case 'OFFSCREEN_CREATE_PNG_BLOB_URL': {
        try {
          const mime =
            rawMessage.mimeType && rawMessage.mimeType.startsWith('image/')
              ? rawMessage.mimeType
              : 'image/png';
          const blob = base64ToBlob(rawMessage.pngBase64, mime, 'image/png');
          const url = createTrackedBlobUrl(blob);
          sendResponse({ ok: true, url });
        } catch (err) {
          sendResponse({
            ok: false,
            error: err instanceof Error ? err.message : 'Failed to build image blob url',
          });
        }
        return false;
      }

      case 'OFFSCREEN_CANCEL_JOB': {
        markJobCancelled(rawMessage.jobId);
        clearIncomingStream(rawMessage.jobId);
        const ctrl = activeFetchControllers.get(rawMessage.jobId);
        if (ctrl) {
          ctrl.abort();
          activeFetchControllers.delete(rawMessage.jobId);
        }
        return false;
      }

      case 'OFFSCREEN_REVOKE_URL': {
        const extOrigin = new URL(chrome.runtime.getURL('')).origin;
        if (isExtensionOwnedBlobUrl(rawMessage.url, extOrigin)) {
          revokeTrackedBlobUrl(rawMessage.url);
        }
        return false;
      }

      default:
        return false;
    }
  }
);
