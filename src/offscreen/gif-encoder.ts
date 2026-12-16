import { GIFEncoder, applyPalette, quantize } from 'gifenc';

export interface EncodedFrameInput {
  rgba: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

export interface GifEncodeParams {
  width: number;
  height: number;
  fps: number;
  maxColors: number;
  dither: boolean;
  isCancelled?: () => boolean;
  onProgress?: (frameIndex: number, totalFrames: number) => void;
}

// Normalized 4x4 Bayer threshold matrix in [-0.5, +0.5]
const BAYER_4X4 = [
  0 / 16 - 0.5, 8 / 16 - 0.5, 2 / 16 - 0.5, 10 / 16 - 0.5,
  12 / 16 - 0.5, 4 / 16 - 0.5, 14 / 16 - 0.5, 6 / 16 - 0.5,
  3 / 16 - 0.5, 11 / 16 - 0.5, 1 / 16 - 0.5, 9 / 16 - 0.5,
  15 / 16 - 0.5, 7 / 16 - 0.5, 13 / 16 - 0.5, 5 / 16 - 0.5,
];

/**
 * Applies lightweight ordered Bayer 4x4 dithering to an RGBA buffer copy.
 * Reduces banding in quantized palettes while staying LZW-friendly.
 */
export function applyOrderedDither(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  strength = 14
): Uint8Array {
  const out = new Uint8Array(rgba.length);
  for (let y = 0; y < height; y++) {
    const rowOffset = (y & 3) * 4;
    const yBase = y * width;
    for (let x = 0; x < width; x++) {
      const bias = BAYER_4X4[rowOffset + (x & 3)] * strength;
      const idx = (yBase + x) * 4;
      out[idx] = clampByte(rgba[idx] + bias);
      out[idx + 1] = clampByte(rgba[idx + 1] + bias);
      out[idx + 2] = clampByte(rgba[idx + 2] + bias);
      out[idx + 3] = 255;
    }
  }
  return out;
}

function clampByte(v: number): number {
  if (v < 0) return 0;
  if (v > 255) return 255;
  return v | 0;
}

export class JobCancelledError extends Error {
  constructor() {
    super('Conversion cancelled');
    this.name = 'JobCancelledError';
  }
}

/**
 * Encodes an array of RGBA frames into a looping GIF89a Uint8Array.
 */
export async function encodeFramesToGif(
  frames: EncodedFrameInput[],
  params: GifEncodeParams
): Promise<Uint8Array> {
  if (frames.length === 0) {
    throw new Error('No video frames were captured.');
  }

  const gif = GIFEncoder();
  const delayMs = Math.max(20, Math.round(1000 / Math.max(1, params.fps)));
  const maxColors = Math.max(16, Math.min(256, params.maxColors));
  const ditherStrength = maxColors >= 128 ? 10 : 16;

  for (let i = 0; i < frames.length; i++) {
    if (params.isCancelled?.()) {
      throw new JobCancelledError();
    }

    const frame = frames[i];
    const sourceRgba = params.dither
      ? applyOrderedDither(frame.rgba, params.width, params.height, ditherStrength)
      : frame.rgba;

    const palette = quantize(sourceRgba, maxColors, { format: 'rgb565' });
    const indexed = applyPalette(sourceRgba, palette, 'rgb565');

    gif.writeFrame(indexed, params.width, params.height, {
      palette,
      delay: delayMs,
      repeat: i === 0 ? 0 : undefined,
      dispose: 1,
    });

    params.onProgress?.(i + 1, frames.length);

    // Yield periodically so progress messages & cancel requests remain responsive
    if ((i + 1) % 4 === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  gif.finish();
  return gif.bytes();
}
