import type { ActionExecutionContext, ContextActionModule } from '../types.js';

export interface VideoToGifHandlers {
  startInstantConversion: (
    ctx: ActionExecutionContext,
    mode: 'standard' | 'capped'
  ) => Promise<void>;
  openCustomModal: (ctx: ActionExecutionContext) => Promise<void>;
  grabVideoFrame: (ctx: ActionExecutionContext) => Promise<void>;
}

/**
 * Modular right-click action pack for html5 videos:
 *  - Save as gif (instant, smart defaults)
 *  - Save as gif (under 50mb) (instant, strict adaptive size cap)
 *  - Save as gif (custom...) (interactive trim, speed, reverse/boomerang, fps, width & size cap)
 *  - Grab video frame as png (instant lossless PNG capture -> draggable top-right dock)
 */
export function createVideoToGifModule(
  handlers: VideoToGifHandlers
): ContextActionModule {
  return {
    id: 'video-to-gif',
    name: 'Video to gif',
    description: 'Right-click any video to convert to gif or grab the current frame.',
    actions: [
      {
        id: 'video-save-gif',
        getTitle: () => 'Save as gif',
        description:
          'Instantly convert the right-clicked video to a gif using your default settings.',
        contexts: ['video'],
        defaultEnabled: true,
        supportsOverlayVideo: true,
        execute: (ctx) => handlers.startInstantConversion(ctx, 'standard'),
      },
      {
        id: 'video-save-gif-capped',
        getTitle: (settings) => {
          const cap = Math.max(1, Math.round(settings.gifDefaults.sizeCapMb));
          return `Save as gif (under ${cap}mb)`;
        },
        description:
          'Instantly convert to gif and automatically optimize resolution, frame rate, and palette to stay under your mb limit.',
        contexts: ['video'],
        defaultEnabled: true,
        supportsOverlayVideo: true,
        execute: (ctx) => handlers.startInstantConversion(ctx, 'capped'),
      },
      {
        id: 'video-save-gif-custom',
        getTitle: () => 'Save as gif (custom...)',
        description:
          'Open an interactive overlay to trim, change speed, reverse or boomerang, and tune quality or size cap.',
        contexts: ['video'],
        defaultEnabled: true,
        supportsOverlayVideo: true,
        execute: (ctx) => handlers.openCustomModal(ctx),
      },
      {
        id: 'video-grab-frame',
        getTitle: () => 'Grab video frame as png',
        description:
          'Capture the exact current video frame as a lossless png and open it in the draggable top-right dock.',
        contexts: ['video'],
        defaultEnabled: true,
        supportsOverlayVideo: true,
        execute: (ctx) => handlers.grabVideoFrame(ctx),
      },
    ],
  };
}
