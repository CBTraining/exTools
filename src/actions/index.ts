import {
  createImageShelfModule,
  type ImageShelfHandlers,
} from './image-shelf/index.js';
import { ActionRegistry } from './registry.js';
import {
  createUtilitiesModule,
  type UtilitiesHandlers,
} from './utilities/index.js';
import {
  createVideoToGifModule,
  type VideoToGifHandlers,
} from './video-to-gif/index.js';

export interface RegistryDependencies {
  videoToGif: VideoToGifHandlers;
  imageShelf: ImageShelfHandlers;
  utilities: UtilitiesHandlers;
}

/**
 * Central registration point for all right-click action modules.
 */
export function createActionRegistry(deps: RegistryDependencies): ActionRegistry {
  const registry = new ActionRegistry();

  registry.registerModule(createVideoToGifModule(deps.videoToGif));
  registry.registerModule(createImageShelfModule(deps.imageShelf));
  registry.registerModule(createUtilitiesModule(deps.utilities));

  return registry;
}

export { ActionRegistry } from './registry.js';
export type { ContextAction, ContextActionModule, ActionExecutionContext } from './types.js';
