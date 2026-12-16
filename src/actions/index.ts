import { ActionRegistry } from './registry.js';
import {
  createVideoToGifModule,
  type VideoToGifHandlers,
} from './video-to-gif/index.js';

export interface RegistryDependencies {
  videoToGif: VideoToGifHandlers;
}

/**
 * Central registration point for all right-click action modules.
 *
 * To add a new right-click feature in the future (e.g., Image -> PNG, Copy Clean URL):
 * 1. Create a module under `src/actions/<your-module>/index.ts` returning a `ContextActionModule`.
 * 2. Register it below with `registry.registerModule(...)`.
 * The context menu builder, settings toggles in the popup, and click router wire up automatically.
 */
export function createActionRegistry(deps: RegistryDependencies): ActionRegistry {
  const registry = new ActionRegistry();

  registry.registerModule(createVideoToGifModule(deps.videoToGif));

  return registry;
}

export { ActionRegistry } from './registry.js';
export type { ContextAction, ContextActionModule, ActionExecutionContext } from './types.js';
