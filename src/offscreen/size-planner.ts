import type { GifConversionOptions, GifPlaybackMode } from '../shared/types.js';

export interface EncodePlan {
  width: number;
  height: number;
  fps: number;
  maxColors: number;
  dither: boolean;
  frameCount: number;
}

const MIN_WIDTH = 96;
const MIN_HEIGHT = 54;
const MIN_FPS = 5;
const MAX_DEFAULT_ORIGINAL_WIDTH = 3840;

/**
 * Computes effective GIF output duration in seconds given source clip duration,
 * playback speed multiplier, and playback direction (boomerang doubles playback span).
 */
export function computeEffectiveGifDuration(
  clipDurationSec: number,
  speed = 1,
  playbackMode: GifPlaybackMode = 'normal'
): number {
  const safeClip = Math.max(0.1, clipDurationSec);
  const safeSpeed = Math.max(0.25, Math.min(4, Number.isFinite(speed) ? speed : 1));
  const scaled = Math.max(0.1, safeClip / safeSpeed);
  return playbackMode === 'boomerang' ? scaled * 2 : scaled;
}

/**
 * Builds the exact ordered sequence of source timestamps (seconds) to sample.
 * Keeps memory usage O(1) for normal, reverse, and seamless boomerang loops.
 */
export function buildFrameTimestamps(
  startSec: number,
  clipDurationSec: number,
  frameCount: number,
  playbackMode: GifPlaybackMode = 'normal'
): number[] {
  const total = Math.max(1, Math.round(frameCount));
  const dur = Math.max(0.05, clipDurationSec);

  if (total === 1) {
    return [startSec];
  }

  if (playbackMode === 'reverse') {
    const out: number[] = [];
    const denom = Math.max(1, total - 1);
    for (let i = 0; i < total; i++) {
      out.push(startSec + ((total - 1 - i) / denom) * dur);
    }
    return out;
  }

  if (playbackMode === 'boomerang') {
    // Forward 0..N-1, then backward N-2..1 so looping never duplicates turnaround frames
    const forwardCount = Math.max(2, Math.ceil((total + 2) / 2));
    const denom = Math.max(1, forwardCount - 1);
    const out: number[] = [];
    for (let i = 0; i < forwardCount; i++) {
      out.push(startSec + (i / denom) * dur);
    }
    for (let i = forwardCount - 2; i >= 1; i--) {
      out.push(startSec + (i / denom) * dur);
    }
    return out;
  }

  // Normal forward playback
  const out: number[] = [];
  const step = dur / total;
  for (let i = 0; i < total; i++) {
    out.push(startSec + i * step);
  }
  return out;
}

/**
 * Empirical average bytes per pixel per frame for LZW-compressed video GIFs.
 * Slightly conservative so initial plans avoid wasting passes on huge clips.
 */
export function estimatedBytesPerPixel(maxColors: number): number {
  if (maxColors <= 32) return 0.2;
  if (maxColors <= 64) return 0.28;
  if (maxColors <= 128) return 0.36;
  return 0.45;
}

export function estimateGifBytes(
  width: number,
  height: number,
  durationSec: number,
  fps: number,
  maxColors: number
): number {
  const frames = Math.max(1, Math.round(Math.max(0.1, durationSec) * fps));
  return Math.round(width * height * frames * estimatedBytesPerPixel(maxColors));
}

function makeEven(n: number): number {
  const rounded = Math.round(n);
  return rounded % 2 === 0 ? rounded : Math.max(2, rounded - 1);
}

export function scaleDimensions(
  srcWidth: number,
  srcHeight: number,
  targetWidth: number
): { width: number; height: number } {
  const safeSrcW = Math.max(2, srcWidth);
  const safeSrcH = Math.max(2, srcHeight);
  const aspect = safeSrcH / safeSrcW;

  const clampedW = Math.max(MIN_WIDTH, Math.min(safeSrcW, targetWidth));
  const width = makeEven(clampedW);
  const height = Math.max(MIN_HEIGHT, makeEven(width * aspect));
  return { width, height };
}

/**
 * Computes a smart first-pass encoding plan for a video clip.
 * When `options.maxBytes` is provided (e.g., 50 MB), pre-adjusts resolution,
 * FPS, or palette depth only if the naive plan is projected to exceed the budget.
 */
export function computeInitialPlan(
  srcWidth: number,
  srcHeight: number,
  durationSec: number,
  options: GifConversionOptions
): EncodePlan {
  const safeDuration = computeEffectiveGifDuration(
    durationSec,
    options.speed ?? 1,
    options.playbackMode ?? 'normal'
  );
  const requestedMaxWidth =
    options.maxWidth > 0
      ? Math.min(srcWidth, options.maxWidth)
      : Math.min(srcWidth, MAX_DEFAULT_ORIGINAL_WIDTH);

  let { width, height } = scaleDimensions(srcWidth, srcHeight, requestedMaxWidth);
  let fps = Math.max(MIN_FPS, Math.min(24, Math.round(options.fps)));
  let maxColors = normalizeColors(options.maxColors);
  const dither = options.dither;

  if (options.maxBytes && options.maxBytes > 0) {
    // Target 92% of budget on initial estimate so we rarely need a second pass
    const budget = options.maxBytes * 0.92;
    let est = estimateGifBytes(width, height, safeDuration, fps, maxColors);

    if (est > budget) {
      // 1) Scale resolution down first (preserving visual smoothness)
      const ratio = budget / est;
      const scale = Math.sqrt(ratio);
      const minComfortWidth = Math.min(width, 320);
      const candidateWidth = Math.max(minComfortWidth, Math.floor(width * scale));
      ({ width, height } = scaleDimensions(srcWidth, srcHeight, candidateWidth));
      est = estimateGifBytes(width, height, safeDuration, fps, maxColors);
    }

    if (est > budget && fps > 10) {
      // 2) Step FPS down smoothly (down to 10 fps before shrinking further)
      const fpsRatio = budget / est;
      fps = Math.max(10, Math.floor(fps * fpsRatio));
      est = estimateGifBytes(width, height, safeDuration, fps, maxColors);
    }

    if (est > budget && maxColors > 128) {
      // 3) Reduce palette to 128 colors
      maxColors = 128;
      est = estimateGifBytes(width, height, safeDuration, fps, maxColors);
    }

    if (est > budget) {
      // 4) Scale width further down if needed for very long clips / tight caps
      const ratio = budget / est;
      const scale = Math.sqrt(ratio);
      const candidateWidth = Math.max(MIN_WIDTH, Math.floor(width * scale));
      ({ width, height } = scaleDimensions(srcWidth, srcHeight, candidateWidth));
      est = estimateGifBytes(width, height, safeDuration, fps, maxColors);
    }

    if (est > budget && fps > MIN_FPS) {
      fps = Math.max(MIN_FPS, Math.floor(fps * (budget / est)));
      est = estimateGifBytes(width, height, safeDuration, fps, maxColors);
    }

    if (est > budget && maxColors > 64) {
      maxColors = 64;
    }
  }

  const frameCount = Math.max(1, Math.round(safeDuration * fps));
  return { width, height, fps, maxColors, dither, frameCount };
}

/**
 * Computes a strictly smaller plan after an encoded GIF exceeds `maxBytes`.
 * Uses the actual measured byte size for accurate convergence in 1-2 extra passes.
 */
export function computeNextPassPlan(
  current: EncodePlan,
  srcWidth: number,
  srcHeight: number,
  durationSec: number,
  actualBytes: number,
  maxBytes: number,
  attempt: number
): EncodePlan {
  const safeDuration = Math.max(0.1, durationSec);
  // Leave a 10% safety cushion (tightening on later attempts)
  const safety = attempt >= 3 ? 0.78 : 0.88;
  const neededRatio = Math.min(0.92, (maxBytes * safety) / Math.max(1, actualBytes));

  let width = current.width;
  let height = current.height;
  let fps = current.fps;
  let maxColors = current.maxColors;
  let dither = current.dither;

  // Disable dithering on aggressive retries (dither adds high-frequency noise that inflates LZW)
  if (attempt >= 2 && neededRatio < 0.8) {
    dither = false;
  }

  let remainingFactor = neededRatio;

  // Step 1: Drop color count if still high and we need meaningful reduction
  if (remainingFactor < 0.85 && maxColors > 128) {
    maxColors = 128;
    remainingFactor /= 0.84;
  } else if (remainingFactor < 0.8 && maxColors > 64) {
    maxColors = 64;
    remainingFactor /= 0.8;
  } else if (attempt >= 3 && maxColors > 32) {
    maxColors = 32;
    remainingFactor /= 0.78;
  }

  // Step 2: Reduce FPS if needed and above floor
  if (remainingFactor < 0.82 && fps > MIN_FPS) {
    const targetFps = Math.max(
      MIN_FPS,
      Math.floor(fps * Math.max(0.55, Math.sqrt(remainingFactor)))
    );
    if (targetFps < fps) {
      remainingFactor /= targetFps / fps;
      fps = targetFps;
    }
  }

  // Step 3: Scale dimensions to absorb the rest of the required byte reduction
  if (remainingFactor < 0.98) {
    const dimScale = Math.min(0.94, Math.sqrt(Math.max(0.08, remainingFactor)));
    const nextW = Math.max(MIN_WIDTH, Math.floor(width * dimScale));
    ({ width, height } = scaleDimensions(srcWidth, srcHeight, nextW));
  }

  // Guarantee progress: if nothing changed, force a measurable step down
  if (
    width === current.width &&
    height === current.height &&
    fps === current.fps &&
    maxColors === current.maxColors
  ) {
    if (width > MIN_WIDTH) {
      ({ width, height } = scaleDimensions(srcWidth, srcHeight, Math.floor(width * 0.78)));
    } else if (fps > MIN_FPS) {
      fps = Math.max(MIN_FPS, fps - 2);
    } else if (maxColors > 32) {
      maxColors = 32;
    }
    dither = false;
  }

  const frameCount = Math.max(1, Math.round(safeDuration * fps));
  return { width, height, fps, maxColors, dither, frameCount };
}

function normalizeColors(c: number): number {
  if (c <= 32) return 32;
  if (c <= 64) return 64;
  if (c <= 128) return 128;
  return 256;
}
