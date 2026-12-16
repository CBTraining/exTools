import type { ActionExecutionContext, ContextActionModule } from '../types.js';

export interface VideoToGifHandlers {
  startInstantConversion: (
    ctx: ActionExecutionContext,
    mode: 'standard' | 'capped'
  ) => Promise<void>;
  openCustomModal: (ctx: ActionExecutionContext) => Promise<void>;
}

/**
 * Modular right-click action pack for HTML5 videos:
 *  - Save as GIF (instant, smart defaults)
 *  - Save as GIF (Under 50MB) (instant, strict adaptive size cap)
 *  - Save as GIF (Custom...) (interactive trim, FPS, resolution & size cap overlay)
 */
export function createVideoToGifModule(
  handlers: VideoToGifHandlers
): ContextActionModule {
  return {
    id: 'video-to-gif',
    name: 'Video to GIF',
    description: 'Right-click any video to convert and save it as a GIF.',
    actions: [
      {
        id: 'video-save-gif',
        getTitle: () => 'Save as GIF',
        description: 'Instantly convert the right-clicked video to a GIF using your default settings.',
        contexts: ['video'],
        defaultEnabled: true,
        supportsOverlayVideo: true,
        execute: (ctx) => handlers.startInstantConversion(ctx, 'standard'),
      },
      {
        id: 'video-save-gif-capped',
        getTitle: (settings) => {
          const cap = Math.max(1, Math.round(settings.gifDefaults.sizeCapMb));
          return `Save as GIF (Under ${cap}MB)`;
        },
        description:
          'Instantly convert to GIF and automatically optimize resolution, FPS, and palette to guarantee the file stays under your MB limit (default 50MB).',
        contexts: ['video'],
        defaultEnabled: true,
        supportsOverlayVideo: true,
        execute: (ctx) => handlers.startInstantConversion(ctx, 'capped'),
      },
      {
        id: 'video-save-gif-custom',
        getTitle: () => 'Save as GIF (Custom...)',
        description:
          'Open an interactive overlay on the page to trim start/end time, choose FPS, width, quality, and custom size cap.',
        contexts: ['video'],
        defaultEnabled: true,
        supportsOverlayVideo: true,
        execute: (ctx) => handlers.openCustomModal(ctx),
      },
    ],
  };
}
