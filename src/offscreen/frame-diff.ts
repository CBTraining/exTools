import { applyPalette, quantize, type PaletteColor } from 'gifenc';
import { applyOrderedDither } from './gif-encoder.js';

export interface FrameDeltaResult {
  /** 1 = pixel changed and must be painted; 0 = unchanged (transparent) */
  changedMask: Uint8Array;
  changedCount: number;
  isIdentical: boolean;
}

export interface QuantizedFrameResult {
  indexed: Uint8Array;
  palette: PaletteColor[];
  transparent: boolean;
  transparentIndex: number;
}

/**
 * Compares `currRgba` against `refRgba` (the current canvas state) using an L1 RGB tolerance.
 * Updates `refRgba` ONLY for changed pixels so cumulative drift never occurs across frames.
 */
export function computeFrameDelta(
  currRgba: Uint8Array,
  refRgba: Uint8Array,
  tolerance = 9
): FrameDeltaResult {
  const pixelCount = currRgba.length >>> 2;
  const changedMask = new Uint8Array(pixelCount);
  let changedCount = 0;

  for (let p = 0; p < pixelCount; p++) {
    const idx = p << 2;
    const dr = currRgba[idx] - refRgba[idx];
    const dg = currRgba[idx + 1] - refRgba[idx + 1];
    const db = currRgba[idx + 2] - refRgba[idx + 2];
    const diff =
      (dr < 0 ? -dr : dr) + (dg < 0 ? -dg : dg) + (db < 0 ? -db : db);

    if (diff > tolerance) {
      changedMask[p] = 1;
      refRgba[idx] = currRgba[idx];
      refRgba[idx + 1] = currRgba[idx + 1];
      refRgba[idx + 2] = currRgba[idx + 2];
      refRgba[idx + 3] = 255;
      changedCount++;
    }
  }

  return {
    changedMask,
    changedCount,
    isIdentical: changedCount === 0,
  };
}

/**
 * Builds a strided RGBA sample buffer for faster quantization on large frames
 * (and focuses palette capacity exclusively on changed pixels for delta frames).
 */
function buildQuantizeSample(
  rgba: Uint8Array,
  changedMask: Uint8Array | null
): Uint8Array {
  const pixelCount = rgba.length >>> 2;

  if (!changedMask) {
    // Subsample large opaque frames to ~120k pixels for ~2x faster palette building
    const stride = pixelCount > 240_000 ? 3 : pixelCount > 120_000 ? 2 : 1;
    if (stride === 1) return rgba;
    const sampleCount = Math.ceil(pixelCount / stride);
    const sample = new Uint8Array(sampleCount * 4);
    let outIdx = 0;
    for (let p = 0; p < pixelCount; p += stride) {
      const inIdx = p << 2;
      sample[outIdx++] = rgba[inIdx];
      sample[outIdx++] = rgba[inIdx + 1];
      sample[outIdx++] = rgba[inIdx + 2];
      sample[outIdx++] = 255;
    }
    return sample;
  }

  // Count changed pixels so we can stride if there are >120k changed pixels
  let changed = 0;
  for (let p = 0; p < pixelCount; p++) {
    if (changedMask[p]) changed++;
  }
  if (changed === 0) return rgba.subarray(0, 4);

  const stride = changed > 240_000 ? 3 : changed > 120_000 ? 2 : 1;
  const maxSample = Math.ceil(changed / stride);
  const sample = new Uint8Array(maxSample * 4);
  let seen = 0;
  let outIdx = 0;
  for (let p = 0; p < pixelCount; p++) {
    if (!changedMask[p]) continue;
    if (stride === 1 || seen % stride === 0) {
      const inIdx = p << 2;
      sample[outIdx++] = rgba[inIdx];
      sample[outIdx++] = rgba[inIdx + 1];
      sample[outIdx++] = rgba[inIdx + 2];
      sample[outIdx++] = 255;
    }
    seen++;
  }
  return outIdx === sample.length ? sample : sample.subarray(0, outIdx);
}

/**
 * Pure frame quantization + indexing kernel used both inside Web Workers and in Node/CPU fallback.
 * When `changedMask` is provided, unchanged pixels receive `transparentIndex` for high LZW compression.
 */
export function quantizeAndIndexFrame(
  rgba: Uint8Array,
  width: number,
  height: number,
  maxColors: number,
  applyCpuDither: boolean,
  changedMask: Uint8Array | null
): QuantizedFrameResult {
  const clampedColors = Math.max(16, Math.min(256, maxColors));
  const ditherStrength = clampedColors >= 128 ? 10 : 16;

  const workingRgba = applyCpuDither
    ? applyOrderedDither(rgba, width, height, ditherStrength)
    : rgba;

  if (!changedMask) {
    const sample = buildQuantizeSample(workingRgba, null);
    const palette = quantize(sample, clampedColors, { format: 'rgb565' });
    const indexed = applyPalette(workingRgba, palette, 'rgb565');
    return {
      indexed,
      palette,
      transparent: false,
      transparentIndex: 0,
    };
  }

  // Reserve 1 slot for the transparent index (up to 255 opaque colors + 1 transparent = 256)
  const opaqueLimit = Math.max(15, Math.min(255, clampedColors - 1));
  const pixelCount = changedMask.length;

  let changedCount = 0;
  for (let p = 0; p < pixelCount; p++) {
    if (changedMask[p] !== 0) changedCount++;
  }

  if (changedCount === 0) {
    const indexed = new Uint8Array(pixelCount);
    indexed.fill(1);
    return {
      indexed,
      palette: [[0, 0, 0], [0, 0, 0]],
      transparent: true,
      transparentIndex: 1,
    };
  }

  // Fast sparse path: when <75% of pixels changed, run nearest-color palette matching
  // ONLY on changed pixels instead of wasting CPU matching unchanged transparent pixels.
  if (changedCount < pixelCount * 0.75) {
    const changedRgba = new Uint8Array(changedCount * 4);
    let outIdx = 0;
    for (let p = 0; p < pixelCount; p++) {
      if (changedMask[p] === 0) continue;
      const inIdx = p << 2;
      changedRgba[outIdx++] = workingRgba[inIdx];
      changedRgba[outIdx++] = workingRgba[inIdx + 1];
      changedRgba[outIdx++] = workingRgba[inIdx + 2];
      changedRgba[outIdx++] = 255;
    }

    const sample = buildQuantizeSample(changedRgba, null);
    const basePalette = quantize(sample, opaqueLimit, { format: 'rgb565' });
    const transparentIndex = basePalette.length;
    const palette: PaletteColor[] = [...basePalette, [0, 0, 0]];

    const changedIndexed = applyPalette(changedRgba, basePalette, 'rgb565');
    const indexed = new Uint8Array(pixelCount);
    indexed.fill(transparentIndex);

    let c = 0;
    for (let p = 0; p < pixelCount; p++) {
      if (changedMask[p] !== 0) {
        indexed[p] = changedIndexed[c++];
      }
    }

    return {
      indexed,
      palette,
      transparent: true,
      transparentIndex,
    };
  }

  const sample = buildQuantizeSample(workingRgba, changedMask);
  const basePalette = quantize(sample, opaqueLimit, { format: 'rgb565' });
  const transparentIndex = basePalette.length;
  const palette: PaletteColor[] = [...basePalette, [0, 0, 0]];

  const indexed = applyPalette(workingRgba, basePalette, 'rgb565');
  for (let p = 0; p < pixelCount; p++) {
    if (changedMask[p] === 0) {
      indexed[p] = transparentIndex;
    }
  }

  return {
    indexed,
    palette,
    transparent: true,
    transparentIndex,
  };
}
