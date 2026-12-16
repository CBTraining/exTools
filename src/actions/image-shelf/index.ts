import type { ActionExecutionContext, ContextActionModule } from '../types.js';

export interface ImageShelfHandlers {
  copyImageAsPng: (ctx: ActionExecutionContext) => Promise<void>;
  saveImageAsFormat: (
    ctx: ActionExecutionContext,
    format: 'png' | 'jpg'
  ) => Promise<void>;
}

/**
 * Modular right-click action pack for images:
 *  - Copy image as png: converts webp/avif/jpg/etc. to lossless png,
 *    copies it to clipboard, and adds it to the top-right draggable png dock.
 *  - Save image as png / Save image as jpg: instant local download bypassing webp/avif.
 */
export function createImageShelfModule(
  handlers: ImageShelfHandlers
): ContextActionModule {
  return {
    id: 'image-shelf',
    name: 'Image tools',
    description: 'Pre-convert images to png or jpg and drag them out from the top right.',
    actions: [
      {
        id: 'image-copy-png',
        getTitle: () => 'Copy image as png',
        description:
          'Convert any image to png, copy it to your clipboard, and show a draggable thumbnail at the top right.',
        contexts: ['image'],
        defaultEnabled: true,
        execute: (ctx) => handlers.copyImageAsPng(ctx),
      },
      {
        id: 'image-save-png',
        getTitle: () => 'Save image as png',
        description:
          'Instantly convert any webp, avif, or jpg image to lossless png and download it locally.',
        contexts: ['image'],
        defaultEnabled: true,
        execute: (ctx) => handlers.saveImageAsFormat(ctx, 'png'),
      },
      {
        id: 'image-save-jpg',
        getTitle: () => 'Save image as jpg',
        description:
          'Instantly convert any webp, avif, or png image to high-quality jpg and download it locally.',
        contexts: ['image'],
        defaultEnabled: true,
        execute: (ctx) => handlers.saveImageAsFormat(ctx, 'jpg'),
      },
    ],
  };
}
