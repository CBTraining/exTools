import type { ActionExecutionContext, ContextActionModule } from '../types.js';

export interface VideoToGifHandlers {
  startInstantConversion: (
    ctx: ActionExecutionContext,
    mode: 'standard' | 'capped'
  ) => Promise<void>;
  openCustomModal: (ctx: ActionExecutionContext) => Promise<void>;
}

/**
 * Modular right-click action pack for html5 videos:
 *  - Save as gif (instant, smart defaults)
 *  - Save as gif (under 50mb) (instant, strict adaptive size cap)
 *  - Save as gif (custom...) (interactive trim, fps, resolution & size cap overlay)
 */
export function createVideoToGifModule(
  handlers: VideoToGifHandlers
): ContextActionModule {
  return {
    id: 'video-to-gif',
    name: 'Video to gif',
    description: 'Right-click any video to convert and save it as a gif.',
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
          'Open an interactive overlay on the page to trim start/end time, choose frame rate, width, quality, and custom size cap.',
        contexts: ['video'],
        defaultEnabled: true,
        supportsOverlayVideo: true,
        execute: (ctx) => handlers.openCustomModal(ctx),
      },
    ],
  };
}
