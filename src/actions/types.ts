import type { ExtensionSettings } from '../shared/types.js';

export interface ActionExecutionContext {
  info: chrome.contextMenus.OnClickData;
  tab: chrome.tabs.Tab;
  settings: ExtensionSettings;
  /** True when triggered via an overlay-detected video fallback item */
  viaOverlayFallback: boolean;
}

export interface ContextAction {
  /** Unique stable ID (e.g., 'video-save-gif') */
  id: string;
  /** Human-readable title (or dynamic function of current settings) */
  getTitle: (settings: ExtensionSettings) => string;
  /** Short description shown in the extension popup */
  description: string;
  /** Chrome context menu contexts where this action appears */
  contexts: chrome.contextMenus.ContextType[];
  /** Enabled by default before user changes settings */
  defaultEnabled: boolean;
  /**
   * When true, the registry also creates a hidden fallback menu item on
   * non-video contexts (page/frame/image/link) that dynamically becomes visible
   * when right-clicking a <video> hidden behind a transparent DOM overlay.
   */
  supportsOverlayVideo?: boolean;
  /** Execute the right-click action */
  execute: (ctx: ActionExecutionContext) => Promise<void>;
}

export interface ContextActionModule {
  /** Unique module ID (e.g., 'video-to-gif') */
  id: string;
  /** Display name in the settings UI (e.g., 'Video to GIF') */
  name: string;
  /** Brief explanation of what this module adds */
  description: string;
  /** Individual right-click actions provided by this module */
  actions: ContextAction[];
}
