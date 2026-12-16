import { describe, expect, it, vi } from 'vitest';
import { createActionRegistry } from '../src/actions/index.js';
import { OVERLAY_MENU_PREFIX } from '../src/actions/registry.js';
import {
  encodeFramesToGif,
  JobCancelledError,
  type EncodedFrameInput,
} from '../src/offscreen/gif-encoder.js';
import {
  computeInitialPlan,
  computeNextPassPlan,
  estimateGifBytes,
} from '../src/offscreen/size-planner.js';
import {
  DEFAULT_SETTINGS,
  deriveGifFilename,
  formatBytes,
  sanitizeFilename,
} from '../src/shared/storage.js';
import type { GifConversionOptions } from '../src/shared/types.js';

function makeSyntheticFrames(
  count: number,
  width: number,
  height: number
): EncodedFrameInput[] {
  const frames: EncodedFrameInput[] = [];
  for (let f = 0; f < count; f++) {
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        rgba[idx] = (x * 3 + f * 25) & 255;
        rgba[idx + 1] = (y * 3 + f * 15) & 255;
        rgba[idx + 2] = ((x + y) * 2 + f * 40) & 255;
        rgba[idx + 3] = 255;
      }
    }
    frames.push({ rgba, width, height });
  }
  return frames;
}

describe('GIF encoder', () => {
  it('encodes multi-frame RGBA input into a valid GIF89a binary', async () => {
    const frames = makeSyntheticFrames(6, 64, 48);
    const progressCalls: number[] = [];

    const bytes = await encodeFramesToGif(frames, {
      width: 64,
      height: 48,
      fps: 12,
      maxColors: 128,
      dither: true,
      onProgress: (i) => progressCalls.push(i),
    });

    // Verify GIF89a magic header and 0x3B trailer
    const header = String.fromCharCode(...bytes.slice(0, 6));
    expect(header).toBe('GIF89a');
    expect(bytes[bytes.length - 1]).toBe(0x3b);
    expect(bytes.byteLength).toBeGreaterThan(200);
    expect(progressCalls).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('produces smaller GIFs when downscaled and palette-reduced', async () => {
    const largeFrames = makeSyntheticFrames(5, 160, 120);
    const smallFrames = makeSyntheticFrames(5, 80, 60);

    const largeBytes = await encodeFramesToGif(largeFrames, {
      width: 160,
      height: 120,
      fps: 15,
      maxColors: 256,
      dither: true,
    });

    const smallBytes = await encodeFramesToGif(smallFrames, {
      width: 80,
      height: 60,
      fps: 15,
      maxColors: 64,
      dither: false,
    });

    expect(smallBytes.byteLength).toBeLessThan(largeBytes.byteLength);
  });

  it('aborts promptly when cancelled', async () => {
    const frames = makeSyntheticFrames(10, 64, 48);
    let count = 0;

    await expect(
      encodeFramesToGif(frames, {
        width: 64,
        height: 48,
        fps: 15,
        maxColors: 128,
        dither: false,
        isCancelled: () => ++count >= 3,
      })
    ).rejects.toBeInstanceOf(JobCancelledError);
  });
});

describe('Adaptive size planner (<50MB optimizer)', () => {
  const baseOptions: GifConversionOptions = {
    fps: 15,
    maxWidth: 720,
    maxColors: 256,
    dither: true,
    startTimeSec: 0,
    filename: 'clip.gif',
  };

  it('preserves high quality when video fits easily under 50MB', () => {
    const plan = computeInitialPlan(1280, 720, 8, {
      ...baseOptions,
      maxBytes: 50 * 1024 * 1024,
    });

    expect(plan.width).toBe(720);
    expect(plan.height).toBe(404);
    expect(plan.fps).toBe(15);
    expect(plan.maxColors).toBe(256);
  });

  it('pre-optimizes huge long videos to stay within 50MB', () => {
    const capBytes = 50 * 1024 * 1024;
    const plan = computeInitialPlan(1920, 1080, 90, {
      ...baseOptions,
      maxWidth: 1280,
      fps: 20,
      maxBytes: capBytes,
    });

    const estimated = estimateGifBytes(
      plan.width,
      plan.height,
      90,
      plan.fps,
      plan.maxColors
    );
    expect(estimated).toBeLessThanOrEqual(capBytes);
    expect(plan.width).toBeLessThan(1280);
  });

  it('strictly reduces plan on retries when measured size exceeds budget', () => {
    const capBytes = 50 * 1024 * 1024;
    const pass1 = computeInitialPlan(1280, 720, 20, {
      ...baseOptions,
      maxBytes: capBytes,
    });

    // Simulate pass 1 coming out at 68 MB (overshot 50 MB)
    const pass2 = computeNextPassPlan(
      pass1,
      1280,
      720,
      20,
      68 * 1024 * 1024,
      capBytes,
      1
    );

    expect(pass2.width * pass2.height * pass2.fps).toBeLessThan(
      pass1.width * pass1.height * pass1.fps
    );
  });
});

describe('Modular ActionRegistry', () => {
  it('registers Video-to-GIF actions, creates menus, and routes clicks', async () => {
    const created: chrome.contextMenus.CreateProperties[] = [];
    const updated: Array<{ id: string | number; visible?: boolean }> = [];

    // Mock minimal chrome.contextMenus API
    globalThis.chrome = {
      runtime: { lastError: undefined },
      contextMenus: {
        removeAll: (cb?: () => void) => cb?.(),
        create: (props: chrome.contextMenus.CreateProperties, cb?: () => void) => {
          created.push(props);
          cb?.();
          return props.id ?? '';
        },
        update: (
          id: string | number,
          props: chrome.contextMenus.UpdateProperties,
          cb?: () => void
        ) => {
          updated.push({ id, visible: props.visible });
          cb?.();
        },
      },
    } as unknown as typeof chrome;

    const startInstantConversion = vi.fn().mockResolvedValue(undefined);
    const openCustomModal = vi.fn().mockResolvedValue(undefined);
    const grabVideoFrame = vi.fn().mockResolvedValue(undefined);
    const copyImageAsPng = vi.fn().mockResolvedValue(undefined);
    const saveImageAsFormat = vi.fn().mockResolvedValue(undefined);
    const copyCleanLink = vi.fn().mockResolvedValue(undefined);
    const pickColor = vi.fn().mockResolvedValue(undefined);

    const registry = createActionRegistry({
      videoToGif: { startInstantConversion, openCustomModal, grabVideoFrame },
      imageShelf: { copyImageAsPng, saveImageAsFormat },
      utilities: { copyCleanLink, pickColor },
    });

    const customSettings = {
      ...structuredClone(DEFAULT_SETTINGS),
      gifDefaults: { ...DEFAULT_SETTINGS.gifDefaults, sizeCapMb: 25 },
    };

    await registry.rebuildContextMenus(customSettings);

    // 4 primary video actions + 4 hidden overlay video actions + 3 image actions + 2 quick tools = 13
    expect(created).toHaveLength(13);
    const cappedItem = created.find((c) => c.id === 'video-save-gif-capped');
    expect(cappedItem?.title).toBe('Save as gif (under 25mb)');

    const grabItem = created.find((c) => c.id === 'video-grab-frame');
    expect(grabItem?.title).toBe('Grab video frame as png');

    const imageItem = created.find((c) => c.id === 'image-copy-png');
    expect(imageItem?.title).toBe('Copy image as png');

    const saveJpgItem = created.find((c) => c.id === 'image-save-jpg');
    expect(saveJpgItem?.title).toBe('Save image as jpg');

    const cleanLinkItem = created.find((c) => c.id === 'utility-clean-link');
    expect(cleanLinkItem?.title).toBe('Copy clean link');

    const pickColorItem = created.find((c) => c.id === 'utility-pick-color');
    expect(pickColorItem?.title).toBe('Pick color');

    const overlayItem = created.find(
      (c) => c.id === `${OVERLAY_MENU_PREFIX}video-save-gif-capped`
    );
    expect(overlayItem?.visible).toBe(false);

    // Toggling overlay video hint reveals all 4 fallback menu items
    await registry.setOverlayVideoMenuVisible(true);
    expect(updated.filter((u) => u.visible === true)).toHaveLength(4);

    // Dispatch click on the overlay fallback item
    const handled = await registry.handleMenuClick(
      {
        menuItemId: `${OVERLAY_MENU_PREFIX}video-save-gif-capped`,
        editable: false,
        pageUrl: 'https://example.com',
      } as chrome.contextMenus.OnClickData,
      { id: 42 } as chrome.tabs.Tab,
      customSettings
    );

    expect(handled).toBe(true);
    expect(startInstantConversion).toHaveBeenCalledTimes(1);
    expect(startInstantConversion.mock.calls[0][1]).toBe('capped');
    expect(startInstantConversion.mock.calls[0][0].viaOverlayFallback).toBe(true);

    // Dispatch Save image as jpg and Copy clean link
    await registry.handleMenuClick(
      {
        menuItemId: 'image-save-jpg',
        editable: false,
        srcUrl: 'https://example.com/photo.webp',
      } as chrome.contextMenus.OnClickData,
      { id: 42 } as chrome.tabs.Tab,
      customSettings
    );
    expect(saveImageAsFormat).toHaveBeenCalledWith(expect.anything(), 'jpg');

    await registry.handleMenuClick(
      {
        menuItemId: 'utility-clean-link',
        editable: false,
        linkUrl: 'https://example.com/?utm_source=test',
      } as chrome.contextMenus.OnClickData,
      { id: 42 } as chrome.tabs.Tab,
      customSettings
    );
    expect(copyCleanLink).toHaveBeenCalledTimes(1);
  });
});

describe('Storage & filename helpers', () => {
  it('derives clean .gif filenames from URLs', () => {
    expect(deriveGifFilename('https://cdn.example.com/clips/funny%20cat.mp4')).toBe(
      'funny_cat.gif'
    );
    expect(sanitizeFilename('a/b:c*d?e')).toBe('a_b_c_d_e');
    expect(formatBytes(50 * 1024 * 1024)).toBe('50.00 mb');
  });
});
