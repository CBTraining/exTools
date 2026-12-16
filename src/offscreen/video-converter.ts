import { GIFEncoder } from 'gifenc';
import { formatBytes } from '../shared/storage.js';
import type {
  GifConversionOptions,
  GifPlaybackMode,
  JobProgressUpdate,
} from '../shared/types.js';
import { computeFrameDelta, type QuantizedFrameResult } from './frame-diff.js';
import { JobCancelledError } from './gif-encoder.js';
import { createOptimalFrameExtractor } from './gpu-processor.js';
import {
  buildFrameTimestamps,
  computeEffectiveGifDuration,
  computeInitialPlan,
  computeNextPassPlan,
  type EncodePlan,
} from './size-planner.js';
import { QuantizeWorkerPool } from './worker-pool.js';

export interface VideoConversionResult {
  gifBytes: Uint8Array;
  width: number;
  height: number;
  fps: number;
  frames: number;
  passes: number;
  backend: 'webgl2-gpu' | 'canvas2d-cpu';
  workerCount: number;
}

const MAX_OPTIMIZATION_PASSES = 5;

function waitForEvent(
  target: EventTarget,
  eventName: string,
  timeoutMs = 15000
): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out waiting for video event "${eventName}"`));
    }, timeoutMs);

    const onEvent = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Failed to decode video data in browser'));
    };

    const cleanup = () => {
      window.clearTimeout(timer);
      target.removeEventListener(eventName, onEvent);
      target.removeEventListener('error', onError);
    };

    target.addEventListener(eventName, onEvent, { once: true });
    target.addEventListener('error', onError, { once: true });
  });
}

async function loadVideoElement(blob: Blob): Promise<{
  video: HTMLVideoElement;
  objectUrl: string;
}> {
  const objectUrl = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous';
  video.src = objectUrl;

  try {
    await waitForEvent(video, 'loadedmetadata', 20000);
    if (video.readyState < 2) {
      await waitForEvent(video, 'loadeddata', 20000);
    }
    return { video, objectUrl };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

async function seekVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  const safeDuration =
    Number.isFinite(video.duration) && video.duration > 0 ? video.duration : timeSec;
  const clamped = Math.max(0, Math.min(Math.max(0, safeDuration - 0.02), timeSec));

  if (Math.abs(video.currentTime - clamped) < 0.005 && video.readyState >= 2) {
    return;
  }

  const seekPromise = waitForEvent(video, 'seeked', 10000);
  video.currentTime = clamped;
  await seekPromise;
}

interface PendingEncodedFrame {
  promise: Promise<QuantizedFrameResult>;
  delayMs: number;
  isFirst: boolean;
}

/**
 * Streaming O(1)-RAM pass:
 * Extracts frames via WebGL2 GPU (or Canvas2D fallback), computes drift-free delta transparency,
 * coalesces identical static frames, quantizes in parallel across Web Workers,
 * and writes completed frames straight into the GIF89a bitstream in order.
 */
async function runStreamingPass(
  video: HTMLVideoElement,
  srcWidth: number,
  srcHeight: number,
  startSec: number,
  durationSec: number,
  playbackMode: GifPlaybackMode,
  plan: EncodePlan,
  pool: QuantizeWorkerPool,
  deltaTolerance: number,
  isCancelled: () => boolean,
  onProgress: (doneFrames: number, totalFrames: number, accelLabel: string) => void
): Promise<{
  gifBytes: Uint8Array;
  emittedFrames: number;
  backend: 'webgl2-gpu' | 'canvas2d-cpu';
}> {
  const extractor = createOptimalFrameExtractor(
    plan.width,
    plan.height,
    srcWidth,
    srcHeight,
    plan.dither,
    plan.maxColors
  );

  const backend = extractor.capabilities.backend;
  const hwLabel = backend === 'webgl2-gpu' ? 'gpu' : 'cpu';
  const workersLabel =
    pool.workerCount > 0
      ? `${pool.workerCount} worker${pool.workerCount === 1 ? '' : 's'}`
      : '1 thread';
  const accelLabel = `${hwLabel} · ${workersLabel}`;

  // If GPU already applied Bayer dithering, skip redundant CPU dithering in workers
  const applyCpuDither = plan.dither && !extractor.capabilities.gpuDithered;

  const gif = GIFEncoder();
  const baseDelayMs = Math.max(20, Math.round(1000 / Math.max(1, plan.fps)));
  const timestamps = buildFrameTimestamps(startSec, durationSec, plan.frameCount, playbackMode);
  const total = timestamps.length;

  // Bounded in-flight window keeps memory usage O(1) even for 300+ frame clips
  const maxInFlight = Math.max(2, (pool.workerCount || 1) * 2);
  const inFlight: PendingEncodedFrame[] = [];

  let refRgba: Uint8Array | null = null;
  let scheduledFrames = 0;
  let emittedFrames = 0;
  let writtenCount = 0;

  const flushOne = async (): Promise<void> => {
    const item = inFlight.shift();
    if (!item) return;
    const quantized = await item.promise;
    if (isCancelled()) throw new JobCancelledError();

    gif.writeFrame(quantized.indexed, plan.width, plan.height, {
      palette: quantized.palette,
      delay: item.delayMs,
      repeat: item.isFirst ? 0 : undefined,
      dispose: 1,
      transparent: quantized.transparent,
      transparentIndex: quantized.transparentIndex,
    });
    emittedFrames++;
    writtenCount++;
    onProgress(writtenCount, total, accelLabel);
  };

  try {
    for (let i = 0; i < total; i++) {
      if (isCancelled()) throw new JobCancelledError();

      const timestamp = timestamps[i];
      await seekVideo(video, timestamp);

      const frameRgba = extractor.extractFrame(video);

      let changedMask: Uint8Array | null = null;
      if (refRgba === null) {
        // Frame 0: full opaque keyframe, initialize reference buffer
        refRgba = new Uint8Array(frameRgba);
      } else {
        const delta = computeFrameDelta(frameRgba, refRgba, deltaTolerance);
        if (delta.isIdentical && inFlight.length > 0) {
          // Static duplicate frame: coalesce its delay into the previous pending frame (0 extra bytes!)
          const prev = inFlight[inFlight.length - 1];
          if (prev.delayMs < 5000) {
            prev.delayMs += baseDelayMs;
            writtenCount++;
            onProgress(writtenCount, total, accelLabel);
            continue;
          }
        }
        changedMask = delta.changedMask;
      }

      const isFirst = scheduledFrames++ === 0;
      const promise = pool.processFrame(
        frameRgba,
        changedMask,
        plan.width,
        plan.height,
        plan.maxColors,
        applyCpuDither
      );

      inFlight.push({
        promise,
        delayMs: baseDelayMs,
        isFirst,
      });

      // Keep at least 1 item in flight (so an immediately following static frame can coalesce into it)
      // while capping concurrency at maxInFlight
      while (inFlight.length > maxInFlight) {
        await flushOne();
      }
    }

    while (inFlight.length > 0) {
      await flushOne();
    }

    gif.finish();
    return {
      gifBytes: gif.bytes(),
      emittedFrames,
      backend,
    };
  } finally {
    extractor.dispose();
  }
}

/**
 * Converts a Video Blob into an optimized GIF89a Uint8Array using GPU acceleration (WebGL2),
 * multi-core Web Workers, streaming O(1) memory, and delta-transparency compression.
 * When `options.maxBytes` is specified (e.g., 50 MB), iterates until strictly within budget.
 */
export async function convertVideoBlobToGif(
  jobId: string,
  videoBlob: Blob,
  options: GifConversionOptions,
  isCancelled: () => boolean,
  emitProgress: (update: JobProgressUpdate) => void
): Promise<VideoConversionResult> {
  const { video, objectUrl } = await loadVideoElement(videoBlob);
  const pool = new QuantizeWorkerPool();

  try {
    if (isCancelled()) throw new JobCancelledError();

    const srcWidth = video.videoWidth || 640;
    const srcHeight = video.videoHeight || 360;
    const totalDuration =
      Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5;

    const startSec = Math.max(0, Math.min(totalDuration - 0.1, options.startTimeSec || 0));
    const rawEnd =
      options.endTimeSec && options.endTimeSec > startSec
        ? Math.min(totalDuration, options.endTimeSec)
        : totalDuration;
    const durationSec = Math.max(0.1, rawEnd - startSec);
    const playbackMode: GifPlaybackMode = options.playbackMode ?? 'normal';
    const effectiveDurationSec = computeEffectiveGifDuration(
      durationSec,
      options.speed ?? 1,
      playbackMode
    );

    let plan = computeInitialPlan(srcWidth, srcHeight, durationSec, options);
    let lastResult: {
      gifBytes: Uint8Array;
      emittedFrames: number;
      backend: 'webgl2-gpu' | 'canvas2d-cpu';
    } | null = null;
    let pass = 1;

    while (pass <= MAX_OPTIMIZATION_PASSES) {
      if (isCancelled()) throw new JobCancelledError();

      const passTag = pass > 1 ? ` (pass ${pass})` : '';
      // Slightly looser delta tolerance on aggressive compression retries increases LZW savings
      const deltaTolerance = pass === 1 ? 8 : Math.min(22, 8 + pass * 4);

      emitProgress({
        jobId,
        phase: pass > 1 ? 'optimizing' : 'encoding',
        percent: pass === 1 ? 10 : 52,
        label:
          pass > 1
            ? `Optimizing for <${formatBytes(options.maxBytes ?? 0)}${passTag}...`
            : 'Converting frames to gif...',
        detail: `${plan.width}×${plan.height} · ${plan.fps} fps · ${plan.maxColors} colors`,
      });

      lastResult = await runStreamingPass(
        video,
        srcWidth,
        srcHeight,
        startSec,
        durationSec,
        playbackMode,
        plan,
        pool,
        deltaTolerance,
        isCancelled,
        (doneFrames, totalFrames, accelLabel) => {
          const base = pass === 1 ? 10 : 52;
          const span = pass === 1 ? 85 : 44;
          emitProgress({
            jobId,
            phase: pass > 1 ? 'optimizing' : 'encoding',
            percent: Math.round(base + (doneFrames / totalFrames) * span),
            label:
              pass > 1
                ? `Optimizing${passTag} (${doneFrames}/${totalFrames})`
                : `Encoding gif (${doneFrames}/${totalFrames})`,
            detail: `${plan.width}×${plan.height} · ${plan.fps} fps · ${accelLabel}`,
          });
        }
      );

      if (!options.maxBytes || lastResult.gifBytes.byteLength <= options.maxBytes) {
        return {
          gifBytes: lastResult.gifBytes,
          width: plan.width,
          height: plan.height,
          fps: plan.fps,
          frames: lastResult.emittedFrames,
          passes: pass,
          backend: lastResult.backend,
          workerCount: pool.workerCount,
        };
      }

      const capLabel = formatBytes(options.maxBytes);
      emitProgress({
        jobId,
        phase: 'optimizing',
        percent: 50,
        label: `Output was ${formatBytes(lastResult.gifBytes.byteLength)} — compressing under ${capLabel}...`,
        detail: `Refining quality for pass ${pass + 1}`,
      });

      plan = computeNextPassPlan(
        plan,
        srcWidth,
        srcHeight,
        effectiveDurationSec,
        lastResult.gifBytes.byteLength,
        options.maxBytes,
        pass
      );
      pass++;
    }

    if (!lastResult) {
      throw new Error('GIF encoding produced no output.');
    }

    return {
      gifBytes: lastResult.gifBytes,
      width: plan.width,
      height: plan.height,
      fps: plan.fps,
      frames: lastResult.emittedFrames,
      passes: pass - 1,
      backend: lastResult.backend,
      workerCount: pool.workerCount,
    };
  } finally {
    pool.dispose();
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}
