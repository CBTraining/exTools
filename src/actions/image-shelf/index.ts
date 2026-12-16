import type { ActionExecutionContext, ContextActionModule } from '../types.js';

export interface ImageShelfHandlers {
  copyImageAsPng: (ctx: ActionExecutionContext) => Promise<void>;
}

/**
 * Modular right-click action pack for images:
 *  - Copy image as png: converts webp/avif/jpg/etc. to lossless png,
 *    copies it to clipboard, and opens the top-right draggable png thumbnail.
 */
export function createImageShelfModule(
  handlers: ImageShelfHandlers
): ContextActionModule {
  return {
    id: 'image-shelf',
    name: 'Image shelf',
    description: 'Pre-convert copied images to png and drag them out from the top right.',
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
    ],
  };
}
