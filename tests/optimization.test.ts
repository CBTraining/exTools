import { GIFEncoder } from 'gifenc';
import { describe, expect, it } from 'vitest';
import {
  computeFrameDelta,
  quantizeAndIndexFrame,
} from '../src/offscreen/frame-diff.js';
import {
  clampImageDimensions,
  computeFastFingerprint,
  MAX_IMAGE_DIMENSION,
  parsePngDimensions,
} from '../src/offscreen/image-converter.js';

function makeStaticBgWithMovingBox(
  width: number,
  height: number,
  frameIdx: number
): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  const boxX = 10 + frameIdx * 10;
  const boxY = 20;
  const boxSize = 18;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const inBox =
        x >= boxX && x < boxX + boxSize && y >= boxY && y < boxY + boxSize;
      if (inBox) {
        rgba[idx] = 250;
        rgba[idx + 1] = 80;
        rgba[idx + 2] = 60;
      } else {
        // Textured static background
        rgba[idx] = (x * 2) & 255;
        rgba[idx + 1] = (y * 3) & 255;
        rgba[idx + 2] = ((x ^ y) * 2) & 255;
      }
      rgba[idx + 3] = 255;
    }
  }
  return rgba;
}

describe('Frame-diff delta transparency & quantization optimizations', () => {
  it('detects identical frames with zero changed pixels', () => {
    const f0 = makeStaticBgWithMovingBox(80, 60, 0);
    const ref = new Uint8Array(f0);
    const f1 = new Uint8Array(f0);

    const delta = computeFrameDelta(f1, ref, 8);
    expect(delta.isIdentical).toBe(true);
    expect(delta.changedCount).toBe(0);
  });

  it('prevents cumulative drift by updating reference only on changed pixels', () => {
    const ref = new Uint8Array([100, 100, 100, 255]);
    // Step 1: +2 per channel (total diff = 6 <= tolerance 8) -> ignored, ref stays 100
    const step1 = new Uint8Array([102, 102, 102, 255]);
    const d1 = computeFrameDelta(step1, ref, 8);
    expect(d1.isIdentical).toBe(true);
    expect(ref[0]).toBe(100);

    // Step 2: +4 per channel from original (total diff = 12 > 8) -> NOW triggers update!
    const step2 = new Uint8Array([104, 104, 104, 255]);
    const d2 = computeFrameDelta(step2, ref, 8);
    expect(d2.isIdentical).toBe(false);
    expect(d2.changedCount).toBe(1);
    expect(ref[0]).toBe(104);
  });

  it('shrinks GIF output dramatically via delta transparency on static backgrounds', () => {
    const width = 128;
    const height = 96;
    const frames = Array.from({ length: 8 }, (_, i) =>
      makeStaticBgWithMovingBox(width, height, i)
    );

    // Baseline: full opaque frames
    const opaqueGif = GIFEncoder();
    for (let i = 0; i < frames.length; i++) {
      const q = quantizeAndIndexFrame(frames[i], width, height, 128, false, null);
      opaqueGif.writeFrame(q.indexed, width, height, {
        palette: q.palette,
        delay: 70,
        repeat: i === 0 ? 0 : undefined,
        dispose: 1,
      });
    }
    opaqueGif.finish();
    const opaqueSize = opaqueGif.bytes().byteLength;

    // Optimized: delta transparency
    const deltaGif = GIFEncoder();
    const ref = new Uint8Array(frames[0]);
    for (let i = 0; i < frames.length; i++) {
      const mask = i === 0 ? null : computeFrameDelta(frames[i], ref, 8).changedMask;
      const q = quantizeAndIndexFrame(frames[i], width, height, 128, false, mask);
      deltaGif.writeFrame(q.indexed, width, height, {
        palette: q.palette,
        delay: 70,
        repeat: i === 0 ? 0 : undefined,
        dispose: 1,
        transparent: q.transparent,
        transparentIndex: q.transparentIndex,
      });
    }
    deltaGif.finish();
    const deltaBytes = deltaGif.bytes();

    expect(String.fromCharCode(...deltaBytes.slice(0, 6))).toBe('GIF89a');
    expect(deltaBytes[deltaBytes.length - 1]).toBe(0x3b);
    // Expect at least 40% file-size savings on this partially moving clip
    expect(deltaBytes.byteLength).toBeLessThan(opaqueSize * 0.6);
  });
});

describe('PNG fast-path & decompression-bomb guards', () => {
  it('parses exact dimensions from a valid PNG IHDR header and rejects invalid bytes', () => {
    const validPngHeader = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, // PNG signature
      0x00, 0x00, 0x00, 0x0d, // IHDR length = 13
      0x49, 0x48, 0x44, 0x52, // "IHDR"
      0x00, 0x00, 0x05, 0x00, // width = 1280
      0x00, 0x00, 0x02, 0xd0, // height = 720
    ]);
    expect(parsePngDimensions(validPngHeader)).toEqual({ width: 1280, height: 720 });
    expect(parsePngDimensions(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBeNull();
  });

  it('proportionally clamps oversized image dimensions to protect memory', () => {
    expect(clampImageDimensions(1920, 1080)).toEqual({
      width: 1920,
      height: 1080,
      scaled: false,
    });
    expect(clampImageDimensions(20000, 10000)).toEqual({
      width: MAX_IMAGE_DIMENSION,
      height: MAX_IMAGE_DIMENSION / 2,
      scaled: true,
    });
  });

  it('generates distinct deterministic fingerprints for different PNG payloads', () => {
    const a = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    const b = new Uint8Array([1, 2, 3, 9, 5, 6, 7, 8]);
    expect(computeFastFingerprint(a)).toBe(computeFastFingerprint(new Uint8Array(a)));
    expect(computeFastFingerprint(a)).not.toBe(computeFastFingerprint(b));
  });
});

describe('Video drop-zone file detection', () => {
  it('recognizes dragged video files and ignores non-video files', async () => {
    const { isDraggingVideoFile, extractDroppedVideoFile } = await import(
      '../src/content/video-drop-zone.js'
    );

    const mp4Drag = {
      dataTransfer: {
        types: ['Files'],
        items: [{ kind: 'file', type: 'video/mp4' }],
      },
    } as unknown as DragEvent;
    expect(isDraggingVideoFile(mp4Drag, false)).toBe(true);

    // Windows/macOS Chrome often leaves item.type blank during dragenter/dragover for .mp4/.mov/.mkv
    const emptyMimeOsDrag = {
      dataTransfer: {
        types: ['Files'],
        items: [{ kind: 'file', type: '' }],
      },
    } as unknown as DragEvent;
    expect(isDraggingVideoFile(emptyMimeOsDrag, false)).toBe(true);
    // Internal page drags (e.g., dragging our PNG dock) must never trigger the video drop zone
    expect(isDraggingVideoFile(emptyMimeOsDrag, true)).toBe(false);

    const pngDrag = {
      dataTransfer: {
        types: ['Files'],
        items: [{ kind: 'file', type: 'image/png' }],
      },
    } as unknown as DragEvent;
    expect(isDraggingVideoFile(pngDrag, false)).toBe(false);

    const mkvFile = new File([new Uint8Array(64)], 'demo.mkv', { type: '' });
    const txtFile = new File([new Uint8Array(64)], 'notes.txt', { type: 'text/plain' });
    const dropEvt = {
      dataTransfer: { files: [txtFile, mkvFile] },
    } as unknown as DragEvent;
    expect(extractDroppedVideoFile(dropEvt)?.name).toBe('demo.mkv');
  });
});
