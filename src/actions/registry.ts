import type { ActionDescriptor, ExtensionSettings } from '../shared/types.js';
import type { ContextAction, ContextActionModule } from './types.js';

export const OVERLAY_MENU_PREFIX = 'overlay::';

const OVERLAY_FALLBACK_CONTEXTS: chrome.contextMenus.ContextType[] = [
  'page',
  'frame',
  'image',
  'link',
];

export class ActionRegistry {
  private readonly modules: ContextActionModule[] = [];
  private readonly actionMap = new Map<string, { action: ContextAction; module: ContextActionModule }>();
  private overlayMenuIds = new Set<string>();
  private overlayVisible = false;
  private rebuildQueue: Promise<void> = Promise.resolve();

  registerModule(mod: ContextActionModule): void {
    this.modules.push(mod);
    for (const action of mod.actions) {
      if (this.actionMap.has(action.id)) {
        throw new Error(`Duplicate context action ID: "${action.id}"`);
      }
      this.actionMap.set(action.id, { action, module: mod });
    }
  }

  getModules(): readonly ContextActionModule[] {
    return this.modules;
  }

  getDescriptors(settings: ExtensionSettings): ActionDescriptor[] {
    const out: ActionDescriptor[] = [];
    for (const mod of this.modules) {
      for (const action of mod.actions) {
        out.push({
          id: action.id,
          moduleId: mod.id,
          moduleName: mod.name,
          title: action.getTitle(settings),
          description: action.description,
          contexts: action.contexts,
          defaultEnabled: action.defaultEnabled,
        });
      }
    }
    return out;
  }

  isActionEnabled(action: ContextAction, settings: ExtensionSettings): boolean {
    const explicit = settings.enabledActions[action.id];
    return explicit !== undefined ? explicit : action.defaultEnabled;
  }

  /**
   * Rebuilds all Chrome context menus cleanly from registered modules and settings.
   * Serialized via a promise queue to prevent duplicate ID races on startup/settings updates.
   */
  rebuildContextMenus(settings: ExtensionSettings): Promise<void> {
    this.rebuildQueue = this.rebuildQueue
      .catch(() => {})
      .then(() => this.doRebuildContextMenus(settings));
    return this.rebuildQueue;
  }

  private async doRebuildContextMenus(settings: ExtensionSettings): Promise<void> {
    await new Promise<void>((resolve) => {
      chrome.contextMenus.removeAll(() => {
        void chrome.runtime.lastError;
        resolve();
      });
    });

    this.overlayMenuIds.clear();
    this.overlayVisible = false;

    for (const mod of this.modules) {
      for (const action of mod.actions) {
        if (!this.isActionEnabled(action, settings)) continue;

        const title = action.getTitle(settings);
        await this.createMenuItem({
          id: action.id,
          title,
          contexts: action.contexts,
          visible: true,
        });

        if (action.supportsOverlayVideo && settings.detectOverlayVideos) {
          const overlayId = `${OVERLAY_MENU_PREFIX}${action.id}`;
          this.overlayMenuIds.add(overlayId);
          await this.createMenuItem({
            id: overlayId,
            title,
            contexts: OVERLAY_FALLBACK_CONTEXTS,
            visible: false,
          });
        }
      }
    }
  }

  private createMenuItem(props: chrome.contextMenus.CreateProperties): Promise<void> {
    return new Promise((resolve) => {
      chrome.contextMenus.create(props, () => {
        // Ignore duplicate-id noise if browser fires multiple lifecycle events
        void chrome.runtime.lastError;
        resolve();
      });
    });
  }

  /**
   * Shows or hides overlay-video fallback menu items right before the context menu opens.
   */
  async setOverlayVideoMenuVisible(visible: boolean): Promise<void> {
    if (this.overlayMenuIds.size === 0 || this.overlayVisible === visible) {
      return;
    }
    this.overlayVisible = visible;
    await Promise.all(
      Array.from(this.overlayMenuIds).map(
        (id) =>
          new Promise<void>((resolve) => {
            chrome.contextMenus.update(id, { visible }, () => {
              void chrome.runtime.lastError;
              resolve();
            });
          })
      )
    );
  }

  async handleMenuClick(
    info: chrome.contextMenus.OnClickData,
    tab: chrome.tabs.Tab | undefined,
    settings: ExtensionSettings
  ): Promise<boolean> {
    if (!tab || tab.id === undefined) return false;

    const rawId = String(info.menuItemId);
    const viaOverlayFallback = rawId.startsWith(OVERLAY_MENU_PREFIX);
    const actionId = viaOverlayFallback
      ? rawId.slice(OVERLAY_MENU_PREFIX.length)
      : rawId;

    const entry = this.actionMap.get(actionId);
    if (!entry) return false;

    // Reset overlay visibility after click so normal right-clicks stay clean
    if (viaOverlayFallback) {
      void this.setOverlayVideoMenuVisible(false);
    }

    await entry.action.execute({
      info,
      tab,
      settings,
      viaOverlayFallback,
    });
    return true;
  }
}
