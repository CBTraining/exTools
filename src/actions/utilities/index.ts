import type { ActionExecutionContext, ContextActionModule } from '../types.js';

export interface UtilitiesHandlers {
  copyCleanLink: (ctx: ActionExecutionContext) => Promise<void>;
  pickColor: (ctx: ActionExecutionContext) => Promise<void>;
}

/**
 * Everyday local right-click micro-tools:
 *  - Copy clean link (strips utm, fbclid, gclid, si, Amazon ref/tag, etc.)
 *  - Pick color (Chrome native EyeDropper -> copies hex)
 */
export function createUtilitiesModule(
  handlers: UtilitiesHandlers
): ContextActionModule {
  return {
    id: 'quick-tools',
    name: 'Quick tools',
    description: 'Strip tracking parameters from links and sample colors on screen.',
    actions: [
      {
        id: 'utility-clean-link',
        getTitle: () => 'Copy clean link',
        description:
          'Copy a link or page url with utm, fbclid, gclid, and other tracking parameters stripped.',
        contexts: ['link', 'page'],
        defaultEnabled: true,
        execute: (ctx) => handlers.copyCleanLink(ctx),
      },
      {
        id: 'utility-pick-color',
        getTitle: () => 'Pick color',
        description:
          'Sample any pixel color on screen with the native eyedropper and copy its hex code.',
        contexts: ['page', 'image', 'video', 'frame'],
        defaultEnabled: true,
        execute: (ctx) => handlers.pickColor(ctx),
      },
    ],
  };
}
