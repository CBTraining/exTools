import { describe, expect, it } from 'vitest';
import { hexToRgbString } from '../src/content/color-picker.js';
import { detectDraggedMediaKind } from '../src/content/video-drop-zone.js';
import {
  buildFrameTimestamps,
  computeEffectiveGifDuration,
  computeInitialPlan,
} from '../src/offscreen/size-planner.js';
import {
  deriveJpgFilename,
  mergeSettings,
  sanitizeGifOptions,
  sanitizeImageFilename,
} from '../src/shared/storage.js';
import { cleanTrackingUrl } from '../src/shared/url-cleaner.js';

describe('URL tracker cleaner', () => {
  it('strips common tracking params while keeping functional query params', () => {
    const res = cleanTrackingUrl(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s&si=abc123&pp=ygUJdGVzdA&utm_source=share&fbclid=xyz'
    );
    expect(res.changed).toBe(true);
    expect(res.removedCount).toBe(4);
    const parsed = new URL(res.cleanUrl);
    expect(parsed.searchParams.get('v')).toBe('dQw4w9WgXcQ');
    expect(parsed.searchParams.get('t')).toBe('42s');
    expect(parsed.searchParams.has('si')).toBe(false);
    expect(parsed.searchParams.has('pp')).toBe(false);
    expect(parsed.searchParams.has('utm_source')).toBe(false);
    expect(parsed.searchParams.has('fbclid')).toBe(false);
  });

  it('cleans Amazon /ref= path segments and affiliate params', () => {
    const res = cleanTrackingUrl(
      'https://www.amazon.com/dp/B09G9FPHY6/ref=sr_1_3?qid=1700000&tag=aff-20&sr=8-3'
    );
    expect(res.changed).toBe(true);
    expect(res.cleanUrl).toBe('https://www.amazon.com/dp/B09G9FPHY6');
  });

  it('leaves clean URLs and non-http URLs untouched', () => {
    const clean = cleanTrackingUrl('https://github.com/CBTraining/exTools?tab=readme');
    expect(clean.changed).toBe(false);
    expect(clean.removedCount).toBe(0);

    const nonHttp = cleanTrackingUrl('chrome://extensions/?utm_source=foo');
    expect(nonHttp.changed).toBe(false);
    expect(nonHttp.cleanUrl).toBe('chrome://extensions/?utm_source=foo');
  });
});

describe('GIF speed, reverse, and boomerang timing', () => {
  it('scales effective duration by speed and doubles for boomerang', () => {
    expect(computeEffectiveGifDuration(6, 2, 'normal')).toBeCloseTo(3, 5);
    expect(computeEffectiveGifDuration(6, 0.5, 'normal')).toBeCloseTo(12, 5);
    expect(computeEffectiveGifDuration(4, 1, 'boomerang')).toBeCloseTo(8, 5);
    expect(computeEffectiveGifDuration(4, 2, 'boomerang')).toBeCloseTo(4, 5);
  });

  it('builds monotonically decreasing timestamps for reverse mode', () => {
    const ts = buildFrameTimestamps(2, 4, 5, 'reverse');
    expect(ts).toEqual([6, 5, 4, 3, 2]);
  });

  it('builds seamless boomerang timestamps without repeating turnaround frames', () => {
    const ts = buildFrameTimestamps(1, 3, 6, 'boomerang');
    // Forward: 1, 2, 3, 4; backward interior: 3, 2
    expect(ts).toEqual([1, 2, 3, 4, 3, 2]);
  });

  it('accounts for boomerang & speed in initial size plan budget', () => {
    const baseOpts = sanitizeGifOptions({
      fps: 15,
      maxWidth: 640,
      maxColors: 256,
      dither: true,
      startTimeSec: 0,
      filename: 'clip.gif',
    });
    const fastPlan = computeInitialPlan(640, 360, 4, { ...baseOpts, speed: 2 });
    const boomerangPlan = computeInitialPlan(640, 360, 4, {
      ...baseOpts,
      speed: 1,
      playbackMode: 'boomerang',
    });
    expect(fastPlan.frameCount).toBe(30);
    expect(boomerangPlan.frameCount).toBe(120);
  });
});

describe('Unified dragged media detection', () => {
  function fakeDragEvent(items: Array<{ kind: string; type: string }>): DragEvent {
    return {
      dataTransfer: {
        types: ['Files'],
        items,
      },
    } as unknown as DragEvent;
  }

  it('distinguishes video, image, blank-MIME OS drag, and non-media drags', () => {
    expect(detectDraggedMediaKind(fakeDragEvent([{ kind: 'file', type: 'video/mp4' }]))).toBe(
      'video'
    );
    expect(detectDraggedMediaKind(fakeDragEvent([{ kind: 'file', type: 'image/webp' }]))).toBe(
      'image'
    );
    expect(detectDraggedMediaKind(fakeDragEvent([{ kind: 'file', type: '' }]))).toBe('unknown');
    expect(
      detectDraggedMediaKind(fakeDragEvent([{ kind: 'file', type: 'application/pdf' }]))
    ).toBeNull();
    expect(
      detectDraggedMediaKind(fakeDragEvent([{ kind: 'file', type: 'video/mp4' }]), true)
    ).toBeNull();
  });
});

describe('Settings, filenames & color formatting', () => {
  it('sanitizes new gif options, image compress cap, and jpg/webp filenames', () => {
    const opts = sanitizeGifOptions({ speed: 99, playbackMode: 'boomerang' });
    expect(opts.speed).toBe(4);
    expect(opts.playbackMode).toBe('boomerang');

    const badMode = sanitizeGifOptions({
      playbackMode: 'evil' as unknown as 'normal',
    });
    expect(badMode.playbackMode).toBe('normal');

    const settings = mergeSettings({ imageShelf: { enabled: true, autoDetectNativeCopy: true, compressCapMb: 999 } });
    expect(settings.imageShelf.compressCapMb).toBe(50);

    expect(deriveJpgFilename('https://cdn.example.com/pic.webp')).toBe('pic.jpg');
    expect(sanitizeImageFilename('../photo.avif', 'webp')).toBe('photo.webp');
    expect(hexToRgbString('#2dd4bf')).toBe('rgb(45, 212, 191)');
  });
});

describe('Sparse delta quantization optimization', () => {
  it('indexes only changed pixels and marks all unchanged pixels transparent', async () => {
    const { quantizeAndIndexFrame } = await import('../src/offscreen/frame-diff.js');
    const width = 40;
    const height = 40;
    const pixelCount = width * height;
    const rgba = new Uint8Array(pixelCount * 4);
    const mask = new Uint8Array(pixelCount);

    // Only 10% of pixels changed -> exercises the fast sparse applyPalette path
    for (let p = 0; p < pixelCount; p++) {
      const idx = p * 4;
      if (p < 160) {
        mask[p] = 1;
        rgba[idx] = 163;
        rgba[idx + 1] = 230;
        rgba[idx + 2] = 53;
        rgba[idx + 3] = 255;
      } else {
        rgba[idx] = 20;
        rgba[idx + 1] = 20;
        rgba[idx + 2] = 20;
        rgba[idx + 3] = 255;
      }
    }

    const res = quantizeAndIndexFrame(rgba, width, height, 64, false, mask);
    expect(res.transparent).toBe(true);
    for (let p = 0; p < pixelCount; p++) {
      if (p < 160) {
        expect(res.indexed[p]).not.toBe(res.transparentIndex);
      } else {
        expect(res.indexed[p]).toBe(res.transparentIndex);
      }
    }
  });
});
