// src/actions/image-shelf/index.ts
function createImageShelfModule(handlers) {
  return {
    id: "image-shelf",
    name: "Image shelf",
    description: "Pre-convert copied images to png and drag them out from the top right.",
    actions: [
      {
        id: "image-copy-png",
        getTitle: () => "Copy image as png",
        description: "Convert any image to png, copy it to your clipboard, and show a draggable thumbnail at the top right.",
        contexts: ["image"],
        defaultEnabled: true,
        execute: (ctx) => handlers.copyImageAsPng(ctx)
      }
    ]
  };
}

// src/actions/registry.ts
var OVERLAY_MENU_PREFIX = "overlay::";
var OVERLAY_FALLBACK_CONTEXTS = [
  "page",
  "frame",
  "image",
  "link"
];
var ActionRegistry = class {
  modules = [];
  actionMap = /* @__PURE__ */ new Map();
  overlayMenuIds = /* @__PURE__ */ new Set();
  overlayVisible = false;
  rebuildQueue = Promise.resolve();
  registerModule(mod) {
    this.modules.push(mod);
    for (const action of mod.actions) {
      if (this.actionMap.has(action.id)) {
        throw new Error(`Duplicate context action ID: "${action.id}"`);
      }
      this.actionMap.set(action.id, { action, module: mod });
    }
  }
  getModules() {
    return this.modules;
  }
  getDescriptors(settings) {
    const out = [];
    for (const mod of this.modules) {
      for (const action of mod.actions) {
        out.push({
          id: action.id,
          moduleId: mod.id,
          moduleName: mod.name,
          title: action.getTitle(settings),
          description: action.description,
          contexts: action.contexts,
          defaultEnabled: action.defaultEnabled
        });
      }
    }
    return out;
  }
  isActionEnabled(action, settings) {
    const explicit = settings.enabledActions[action.id];
    return explicit !== void 0 ? explicit : action.defaultEnabled;
  }
  /**
   * Rebuilds all Chrome context menus cleanly from registered modules and settings.
   * Serialized via a promise queue to prevent duplicate ID races on startup/settings updates.
   */
  rebuildContextMenus(settings) {
    this.rebuildQueue = this.rebuildQueue.catch(() => {
    }).then(() => this.doRebuildContextMenus(settings));
    return this.rebuildQueue;
  }
  async doRebuildContextMenus(settings) {
    await new Promise((resolve) => {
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
          visible: true
        });
        if (action.supportsOverlayVideo && settings.detectOverlayVideos) {
          const overlayId = `${OVERLAY_MENU_PREFIX}${action.id}`;
          this.overlayMenuIds.add(overlayId);
          await this.createMenuItem({
            id: overlayId,
            title,
            contexts: OVERLAY_FALLBACK_CONTEXTS,
            visible: false
          });
        }
      }
    }
  }
  createMenuItem(props) {
    return new Promise((resolve) => {
      chrome.contextMenus.create(props, () => {
        void chrome.runtime.lastError;
        resolve();
      });
    });
  }
  /**
   * Shows or hides overlay-video fallback menu items right before the context menu opens.
   */
  async setOverlayVideoMenuVisible(visible) {
    if (this.overlayMenuIds.size === 0 || this.overlayVisible === visible) {
      return;
    }
    this.overlayVisible = visible;
    await Promise.all(
      Array.from(this.overlayMenuIds).map(
        (id) => new Promise((resolve) => {
          chrome.contextMenus.update(id, { visible }, () => {
            void chrome.runtime.lastError;
            resolve();
          });
        })
      )
    );
  }
  async handleMenuClick(info, tab, settings) {
    if (!tab || tab.id === void 0) return false;
    const rawId = String(info.menuItemId);
    const viaOverlayFallback = rawId.startsWith(OVERLAY_MENU_PREFIX);
    const actionId = viaOverlayFallback ? rawId.slice(OVERLAY_MENU_PREFIX.length) : rawId;
    const entry = this.actionMap.get(actionId);
    if (!entry) return false;
    if (viaOverlayFallback) {
      void this.setOverlayVideoMenuVisible(false);
    }
    await entry.action.execute({
      info,
      tab,
      settings,
      viaOverlayFallback
    });
    return true;
  }
};

// src/actions/video-to-gif/index.ts
function createVideoToGifModule(handlers) {
  return {
    id: "video-to-gif",
    name: "Video to gif",
    description: "Right-click any video to convert and save it as a gif.",
    actions: [
      {
        id: "video-save-gif",
        getTitle: () => "Save as gif",
        description: "Instantly convert the right-clicked video to a gif using your default settings.",
        contexts: ["video"],
        defaultEnabled: true,
        supportsOverlayVideo: true,
        execute: (ctx) => handlers.startInstantConversion(ctx, "standard")
      },
      {
        id: "video-save-gif-capped",
        getTitle: (settings) => {
          const cap = Math.max(1, Math.round(settings.gifDefaults.sizeCapMb));
          return `Save as gif (under ${cap}mb)`;
        },
        description: "Instantly convert to gif and automatically optimize resolution, frame rate, and palette to stay under your mb limit.",
        contexts: ["video"],
        defaultEnabled: true,
        supportsOverlayVideo: true,
        execute: (ctx) => handlers.startInstantConversion(ctx, "capped")
      },
      {
        id: "video-save-gif-custom",
        getTitle: () => "Save as gif (custom...)",
        description: "Open an interactive overlay on the page to trim start/end time, choose frame rate, width, quality, and custom size cap.",
        contexts: ["video"],
        defaultEnabled: true,
        supportsOverlayVideo: true,
        execute: (ctx) => handlers.openCustomModal(ctx)
      }
    ]
  };
}

// src/actions/index.ts
function createActionRegistry(deps) {
  const registry2 = new ActionRegistry();
  registry2.registerModule(createVideoToGifModule(deps.videoToGif));
  registry2.registerModule(createImageShelfModule(deps.imageShelf));
  return registry2;
}

// src/shared/messages.ts
var DROP_VIDEO_PORT_NAME = "extools-drop-video";

// src/shared/security.ts
var MAX_FETCH_VIDEO_BYTES = 300 * 1024 * 1024;
var MAX_FETCH_IMAGE_BYTES = 50 * 1024 * 1024;
var MAX_INPAGE_BASE64_CHARS = 70 * 1024 * 1024;
var MODAL_TOKEN_TTL_MS = 10 * 60 * 1e3;
var SHELF_TOKEN_TTL_MS = 60 * 1e3;
function isExtensionOwnSender(sender, runtimeId) {
  return sender.id === runtimeId;
}
function isOffscreenSender(sender, runtimeId, offscreenUrl) {
  return sender.id === runtimeId && sender.tab === void 0 && sender.url === offscreenUrl;
}
function isPopupSender(sender, runtimeId, popupPrefix) {
  if (sender.id !== runtimeId || typeof sender.url !== "string") {
    return false;
  }
  if (!sender.url.startsWith(popupPrefix)) {
    return false;
  }
  const expectedOrigin = new URL(popupPrefix).origin;
  if (sender.origin !== void 0 && sender.origin !== expectedOrigin) {
    return false;
  }
  return true;
}
function isSafeHttpVideoUrl(url) {
  if (!url || typeof url !== "string") return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}
var isSafeHttpUrl = isSafeHttpVideoUrl;
function isExtensionOwnedBlobUrl(url, extensionOrigin) {
  if (typeof url !== "string") return false;
  const expectedPrefix = `blob:${extensionOrigin}/`;
  return url.startsWith(expectedPrefix);
}
function isSameOriginUrl(urlA, urlB) {
  if (!urlA || !urlB) return false;
  try {
    const a = new URL(urlA);
    const b = new URL(urlB);
    return a.origin !== "null" && a.origin === b.origin;
  } catch {
    return false;
  }
}

// src/shared/storage.ts
var SETTINGS_STORAGE_KEY = "extools_settings_v1";
var HISTORY_STORAGE_KEY = "extools_history_v1";
var LEGACY_SETTINGS_KEY = "contextcraft_settings_v1";
var MAX_HISTORY_ITEMS = 8;
var WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
var DEFAULT_SETTINGS = {
  enabledActions: {
    "video-save-gif": true,
    "video-save-gif-capped": true,
    "video-save-gif-custom": true,
    "image-copy-png": true
  },
  gifDefaults: {
    fps: 15,
    maxWidth: 640,
    maxColors: 256,
    dither: true,
    maxDurationSec: 30,
    sizeCapMb: 50
  },
  imageShelf: {
    enabled: true,
    autoDetectNativeCopy: true
  },
  detectOverlayVideos: true,
  enableVideoDropZone: true
};
function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}
function clampFloat(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}
function sanitizeGifOptions(raw, fallbackFilename = "clip.gif") {
  const startTimeSec = clampFloat(raw?.startTimeSec, 0, 36e3, 0);
  let endTimeSec;
  if (raw?.endTimeSec !== void 0 && Number.isFinite(Number(raw.endTimeSec))) {
    const clampedEnd = clampFloat(
      raw.endTimeSec,
      startTimeSec + 0.1,
      startTimeSec + 300,
      startTimeSec + 30
    );
    endTimeSec = clampedEnd;
  }
  let maxBytes;
  if (raw?.maxBytes !== void 0 && Number.isFinite(Number(raw.maxBytes)) && Number(raw.maxBytes) > 0) {
    maxBytes = clampInt(raw.maxBytes, 1e4, 500 * 1024 * 1024, 50 * 1024 * 1024);
  }
  return {
    fps: clampInt(raw?.fps, 5, 24, DEFAULT_SETTINGS.gifDefaults.fps),
    maxWidth: clampInt(raw?.maxWidth, 0, 1920, DEFAULT_SETTINGS.gifDefaults.maxWidth),
    maxColors: clampInt(raw?.maxColors, 16, 256, DEFAULT_SETTINGS.gifDefaults.maxColors),
    dither: typeof raw?.dither === "boolean" ? raw.dither : DEFAULT_SETTINGS.gifDefaults.dither,
    startTimeSec,
    endTimeSec,
    maxBytes,
    filename: sanitizeGifFilename(raw?.filename ?? fallbackFilename)
  };
}
function mergeSettings(stored) {
  if (!stored || typeof stored !== "object") {
    return structuredClone(DEFAULT_SETTINGS);
  }
  const rawActions = stored.enabledActions;
  const enabledActions = { ...DEFAULT_SETTINGS.enabledActions };
  if (rawActions && typeof rawActions === "object") {
    for (const [k, v] of Object.entries(rawActions)) {
      if (typeof v === "boolean" && /^[a-z0-9_-]{1,64}$/i.test(k)) {
        enabledActions[k] = v;
      }
    }
  }
  const rawGif = stored.gifDefaults;
  const rawShelf = stored.imageShelf;
  return {
    enabledActions,
    gifDefaults: {
      fps: clampInt(rawGif?.fps, 5, 24, DEFAULT_SETTINGS.gifDefaults.fps),
      maxWidth: clampInt(rawGif?.maxWidth, 0, 1920, DEFAULT_SETTINGS.gifDefaults.maxWidth),
      maxColors: clampInt(rawGif?.maxColors, 16, 256, DEFAULT_SETTINGS.gifDefaults.maxColors),
      dither: typeof rawGif?.dither === "boolean" ? rawGif.dither : DEFAULT_SETTINGS.gifDefaults.dither,
      maxDurationSec: clampInt(
        rawGif?.maxDurationSec,
        0,
        300,
        DEFAULT_SETTINGS.gifDefaults.maxDurationSec
      ),
      sizeCapMb: clampInt(rawGif?.sizeCapMb, 1, 500, DEFAULT_SETTINGS.gifDefaults.sizeCapMb)
    },
    imageShelf: {
      enabled: typeof rawShelf?.enabled === "boolean" ? rawShelf.enabled : DEFAULT_SETTINGS.imageShelf.enabled,
      autoDetectNativeCopy: typeof rawShelf?.autoDetectNativeCopy === "boolean" ? rawShelf.autoDetectNativeCopy : DEFAULT_SETTINGS.imageShelf.autoDetectNativeCopy
    },
    detectOverlayVideos: typeof stored.detectOverlayVideos === "boolean" ? stored.detectOverlayVideos : DEFAULT_SETTINGS.detectOverlayVideos,
    enableVideoDropZone: typeof stored.enableVideoDropZone === "boolean" ? stored.enableVideoDropZone : DEFAULT_SETTINGS.enableVideoDropZone
  };
}
async function getSettings() {
  const result = await chrome.storage.sync.get([
    SETTINGS_STORAGE_KEY,
    LEGACY_SETTINGS_KEY
  ]);
  const stored = result[SETTINGS_STORAGE_KEY] ?? result[LEGACY_SETTINGS_KEY];
  return mergeSettings(stored);
}
async function saveSettings(patch) {
  const current = await getSettings();
  const next = mergeSettings({
    enabledActions: {
      ...current.enabledActions,
      ...patch.enabledActions ?? {}
    },
    gifDefaults: {
      ...current.gifDefaults,
      ...patch.gifDefaults ?? {}
    },
    imageShelf: {
      ...current.imageShelf,
      ...patch.imageShelf ?? {}
    },
    detectOverlayVideos: patch.detectOverlayVideos ?? current.detectOverlayVideos,
    enableVideoDropZone: patch.enableVideoDropZone ?? current.enableVideoDropZone
  });
  await chrome.storage.sync.set({ [SETTINGS_STORAGE_KEY]: next });
  return next;
}
async function resetSettings() {
  const fresh = structuredClone(DEFAULT_SETTINGS);
  await chrome.storage.sync.set({ [SETTINGS_STORAGE_KEY]: fresh });
  return fresh;
}
function onSettingsChanged(callback) {
  const listener = (changes, areaName) => {
    if (areaName === "sync" && changes[SETTINGS_STORAGE_KEY]) {
      const next = mergeSettings(
        changes[SETTINGS_STORAGE_KEY].newValue
      );
      callback(next);
    }
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
async function getRecentJobs() {
  const result = await chrome.storage.local.get(HISTORY_STORAGE_KEY);
  const list = result[HISTORY_STORAGE_KEY];
  return Array.isArray(list) ? list : [];
}
async function addRecentJob(record) {
  const existing = await getRecentJobs();
  const updated = [record, ...existing.filter((r) => r.id !== record.id)].slice(
    0,
    MAX_HISTORY_ITEMS
  );
  await chrome.storage.local.set({ [HISTORY_STORAGE_KEY]: updated });
}
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 b";
  if (bytes < 1024) return `${Math.round(bytes)} b`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} kb`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} mb`;
}
function sanitizeFilename(raw, fallback = "file") {
  let cleaned = String(raw || "").replace(/[<>:"/\\|?*\u0000-\u001F\u007F]/g, "_").replace(/\.\.+/g, "_").replace(/\s+/g, "_").replace(/_+/g, "_").replace(/^[_.-]+|[_.-]+$/g, "").slice(0, 80);
  if (!cleaned || WINDOWS_RESERVED_NAMES.test(cleaned)) {
    cleaned = fallback;
  }
  return cleaned;
}
function sanitizeGifFilename(raw, fallback = "clip") {
  const withoutExt = String(raw || "").replace(/\.gif$/i, "");
  const base = sanitizeFilename(withoutExt, fallback);
  return `${base}.gif`;
}
function sanitizePngFilename(raw, fallback = "image") {
  const withoutExt = String(raw || "").replace(/\.(png|jpe?g|webp|avif|gif|bmp|svg)$/i, "");
  const base = sanitizeFilename(withoutExt, fallback);
  return `${base}.png`;
}
function deriveMediaStem(srcUrl, pageUrl, fallback = "clip") {
  const candidates = [srcUrl, pageUrl].filter(Boolean);
  for (const candidate of candidates) {
    try {
      const url = new URL(candidate);
      if (url.protocol === "blob:" || url.protocol === "data:") continue;
      const segments = url.pathname.split("/").filter(Boolean);
      const last = segments[segments.length - 1];
      if (last) {
        const stem = decodeURIComponent(last).replace(/\.[a-z0-9]{1,6}$/i, "");
        const clean = sanitizeFilename(stem, "");
        if (clean && clean.length >= 2 && !/^(index|watch|embed|video|media|image|img)$/i.test(clean)) {
          return clean;
        }
      }
      const host = url.hostname.replace(/^www\./, "").split(".")[0];
      if (host) {
        return `${sanitizeFilename(host, fallback)}_${Date.now().toString(36)}`;
      }
    } catch {
    }
  }
  return `${fallback}_${Date.now().toString(36)}`;
}
function deriveGifFilename(srcUrl, pageUrl) {
  return `${deriveMediaStem(srcUrl, pageUrl, "clip")}.gif`;
}
function derivePngFilename(srcUrl, pageUrl) {
  return `${deriveMediaStem(srcUrl, pageUrl, "image")}.png`;
}

// src/background/offscreen-manager.ts
var OFFSCREEN_DOCUMENT_PATH = "offscreen/offscreen.html";
var IDLE_CLOSE_DELAY_MS = 45e3;
var creatingPromise = null;
var activeLeases = 0;
var idleCloseTimer = null;
function cancelIdleClose() {
  if (idleCloseTimer !== null) {
    clearTimeout(idleCloseTimer);
    idleCloseTimer = null;
  }
}
function scheduleIdleClose() {
  cancelIdleClose();
  if (activeLeases > 0) return;
  idleCloseTimer = setTimeout(() => {
    idleCloseTimer = null;
    if (activeLeases > 0) return;
    if (typeof chrome.offscreen?.closeDocument === "function") {
      void chrome.offscreen.closeDocument().catch(() => {
      });
    }
  }, IDLE_CLOSE_DELAY_MS);
}
function acquireOffscreenLease() {
  activeLeases++;
  cancelIdleClose();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeLeases = Math.max(0, activeLeases - 1);
    if (activeLeases === 0) {
      scheduleIdleClose();
    }
  };
}
async function ensureOffscreenDocument() {
  cancelIdleClose();
  const offscreenUrl = chrome.runtime.getURL(OFFSCREEN_DOCUMENT_PATH);
  if (typeof chrome.runtime.getContexts === "function") {
    const existing = await chrome.runtime.getContexts({
      contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
      documentUrls: [offscreenUrl]
    });
    if (existing.length > 0) {
      return;
    }
  }
  if (creatingPromise) {
    await creatingPromise;
    return;
  }
  creatingPromise = chrome.offscreen.createDocument({
    url: OFFSCREEN_DOCUMENT_PATH,
    reasons: [chrome.offscreen.Reason.BLOBS, chrome.offscreen.Reason.CLIPBOARD],
    justification: "Decode video frames to gif blobs, pre-convert copied images to png, and detect copied clipboard images."
  }).catch((err) => {
    const msg = err instanceof Error ? err.message : String(err);
    if (!msg.includes("Only a single offscreen document")) {
      throw err;
    }
  }).finally(() => {
    creatingPromise = null;
  });
  await creatingPromise;
}

// src/background/image-shelf-manager.ts
var SESSION_SHELF_KEY = "extools_active_shelf_v1";
var MAX_SESSION_STORE_BASE64_CHARS = 75e5;
var TAB_COPY_COOLDOWN_MS = 350;
function generateToken(prefix) {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return `${prefix}_${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}
var ImageShelfManager = class {
  pendingRequests = /* @__PURE__ */ new Map();
  tabInFlight = /* @__PURE__ */ new Set();
  tabLastTrigger = /* @__PURE__ */ new Map();
  currentShelf = null;
  hydratedFromSession = false;
  lastClipboardFingerprint = null;
  async ensureHydrated() {
    if (this.currentShelf) return this.currentShelf;
    if (this.hydratedFromSession) return null;
    this.hydratedFromSession = true;
    try {
      if (chrome.storage?.session) {
        const res = await chrome.storage.session.get(SESSION_SHELF_KEY);
        const stored = res[SESSION_SHELF_KEY];
        if (stored && typeof stored.shelfToken === "string" && stored.pngBase64) {
          this.currentShelf = stored;
        }
      }
    } catch {
    }
    return this.currentShelf;
  }
  async persistShelf(payload) {
    this.currentShelf = payload;
    this.hydratedFromSession = true;
    try {
      if (!chrome.storage?.session) return;
      if (payload && payload.pngBase64.length <= MAX_SESSION_STORE_BASE64_CHARS) {
        await chrome.storage.session.set({ [SESSION_SHELF_KEY]: payload });
      } else {
        await chrome.storage.session.remove(SESSION_SHELF_KEY);
      }
    } catch {
    }
  }
  tryAcquireTabSlot(tabId) {
    const now = Date.now();
    const last = this.tabLastTrigger.get(tabId) ?? 0;
    if (this.tabInFlight.has(tabId) || now - last < TAB_COPY_COOLDOWN_MS) {
      return false;
    }
    this.tabInFlight.add(tabId);
    this.tabLastTrigger.set(tabId, now);
    return true;
  }
  releaseTabSlot(tabId) {
    this.tabInFlight.delete(tabId);
  }
  isScriptableUrl(url) {
    if (!url) return false;
    return /^https?:\/\//i.test(url) || /^file:\/\//i.test(url);
  }
  async sendToTopFrame(tabId, message, allowInject = true) {
    try {
      await chrome.tabs.sendMessage(tabId, message, { frameId: 0 });
    } catch {
      if (!allowInject) return;
      try {
        await chrome.scripting.executeScript({
          target: { tabId, frameIds: [0] },
          files: ["content.js"]
        });
        await chrome.tabs.sendMessage(tabId, message, { frameId: 0 });
      } catch {
      }
    }
  }
  async callOffscreenImage(requestId, message) {
    const releaseLease = acquireOffscreenLease();
    try {
      await ensureOffscreenDocument();
    } catch (err) {
      releaseLease();
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Offscreen init failed"
      };
    }
    return await new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pendingRequests.delete(requestId);
        releaseLease();
        resolve({ ok: false, error: "Image conversion timed out" });
      }, 2e4);
      this.pendingRequests.set(requestId, { resolve, timer, releaseLease });
      chrome.runtime.sendMessage(message).catch((err) => {
        clearTimeout(timer);
        this.pendingRequests.delete(requestId);
        releaseLease();
        resolve({
          ok: false,
          error: err instanceof Error ? err.message : "Offscreen dispatch failed"
        });
      });
    });
  }
  handleOffscreenImageResult(payload) {
    const pending = this.pendingRequests.get(payload.requestId);
    if (!pending) return;
    clearTimeout(pending.timer);
    this.pendingRequests.delete(payload.requestId);
    pending.releaseLease();
    pending.resolve(payload);
  }
  async activateGlobalShelf(sourceTabId, res, filename, writeToClipboard) {
    if (!res.ok || !res.pngBase64 || !res.width || !res.height || !res.bytes) {
      return;
    }
    if (res.fingerprint) {
      this.lastClipboardFingerprint = res.fingerprint;
    }
    const safeFilename = sanitizePngFilename(filename);
    const shelfToken = generateToken("shelf");
    const payload = {
      shelfToken,
      pngBase64: res.pngBase64,
      width: res.width,
      height: res.height,
      bytes: res.bytes,
      filename: safeFilename
    };
    await this.persistShelf(payload);
    await this.sendToTopFrame(sourceTabId, {
      type: "SHOW_IMAGE_SHELF",
      payload,
      writeToClipboard
    });
  }
  /**
   * Returns the active global PNG shelf so newly loaded tabs render it immediately.
   */
  async getActiveShelf() {
    return await this.ensureHydrated();
  }
  /**
   * Called on tab activation or navigation so the persistent PNG shelf follows the user between tabs.
   */
  async syncShelfToTab(tabId, tabUrl) {
    const shelf = await this.ensureHydrated();
    if (!shelf) return;
    if (tabUrl && !this.isScriptableUrl(tabUrl)) return;
    await this.sendToTopFrame(
      tabId,
      {
        type: "SHOW_IMAGE_SHELF",
        payload: shelf,
        writeToClipboard: false
      },
      true
    );
  }
  /**
   * Dismisses the global PNG shelf everywhere when the user clicks × or swipes it away.
   */
  async dismissShelf(shelfToken) {
    const current = await this.ensureHydrated();
    if (!current || current.shelfToken !== shelfToken) {
      return;
    }
    await this.persistShelf(null);
    try {
      const tabs = await chrome.tabs.query({});
      await Promise.all(
        tabs.filter((t) => t.id !== void 0 && this.isScriptableUrl(t.url)).map(
          (t) => this.sendToTopFrame(
            t.id,
            { type: "HIDE_IMAGE_SHELF", shelfToken },
            false
          )
        )
      );
    } catch {
    }
  }
  /**
   * Triggered by exTools right-click -> "Copy image as png".
   */
  async copyImageAsPngFromContextMenu(ctx) {
    const tabId = ctx.tab.id;
    const imageUrl = ctx.info.srcUrl;
    if (tabId === void 0 || !imageUrl) return;
    const pageUrl = ctx.info.pageUrl ?? ctx.tab.url ?? "";
    const filename = derivePngFilename(imageUrl, pageUrl);
    if (imageUrl.startsWith("data:image/")) {
      const comma = imageUrl.indexOf(",");
      if (comma > 0) {
        const meta = imageUrl.slice(5, comma);
        const mime = meta.split(";")[0] || "image/png";
        const base64Data = imageUrl.slice(comma + 1);
        await this.handleCopiedImageBase64(tabId, mime, base64Data, filename, true);
        return;
      }
    }
    if (!isSafeHttpUrl(imageUrl)) return;
    const requestId = generateToken("img");
    const res = await this.callOffscreenImage(requestId, {
      type: "OFFSCREEN_CONVERT_IMAGE_URL",
      requestId,
      imageUrl,
      includeCredentials: isSameOriginUrl(imageUrl, pageUrl)
    });
    await this.activateGlobalShelf(tabId, res, filename, true);
  }
  /**
   * Triggered when user copies an image via trusted Ctrl/Cmd+C.
   */
  async handleCopiedImageUrl(tabId, pageUrl, imageUrl, suggestedFilename) {
    const settings = await getSettings();
    if (!settings.imageShelf.enabled) return;
    if (!isSafeHttpUrl(imageUrl)) return;
    if (!this.tryAcquireTabSlot(tabId)) return;
    try {
      const requestId = generateToken("img");
      const res = await this.callOffscreenImage(requestId, {
        type: "OFFSCREEN_CONVERT_IMAGE_URL",
        requestId,
        imageUrl,
        includeCredentials: isSameOriginUrl(imageUrl, pageUrl)
      });
      const filename = suggestedFilename || derivePngFilename(imageUrl, pageUrl);
      await this.activateGlobalShelf(tabId, res, filename, false);
    } finally {
      this.releaseTabSlot(tabId);
    }
  }
  /**
   * Triggered when content script extracts image bytes from a trusted copy event or data: URL.
   */
  async handleCopiedImageBase64(tabId, mimeType, base64Data, suggestedFilename, writeToClipboard = false) {
    const settings = await getSettings();
    if (!writeToClipboard && !settings.imageShelf.enabled) return;
    if (!writeToClipboard && !this.tryAcquireTabSlot(tabId)) return;
    try {
      const requestId = generateToken("img");
      const res = await this.callOffscreenImage(requestId, {
        type: "OFFSCREEN_CONVERT_IMAGE_BASE64",
        requestId,
        mimeType,
        base64Data
      });
      const filename = suggestedFilename || `image_${Date.now().toString(36)}.png`;
      await this.activateGlobalShelf(tabId, res, filename, writeToClipboard);
    } finally {
      if (!writeToClipboard) {
        this.releaseTabSlot(tabId);
      }
    }
  }
  /**
   * Called shortly after a trusted right-click on an <img> to detect Chrome's native "Copy image".
   */
  async checkClipboardForCopiedImage(tabId, suggestedFilename) {
    const settings = await getSettings();
    if (!settings.imageShelf.enabled || !settings.imageShelf.autoDetectNativeCopy) {
      return false;
    }
    if (!this.tryAcquireTabSlot(tabId)) return false;
    try {
      const requestId = generateToken("clip");
      const res = await this.callOffscreenImage(requestId, {
        type: "OFFSCREEN_READ_CLIPBOARD_IMAGE",
        requestId
      });
      if (!res.ok || !res.fingerprint) {
        return false;
      }
      if (res.fingerprint === this.lastClipboardFingerprint) {
        return false;
      }
      const filename = suggestedFilename || `copied_${Date.now().toString(36)}.png`;
      await this.activateGlobalShelf(tabId, res, filename, false);
      return true;
    } finally {
      this.releaseTabSlot(tabId);
    }
  }
  /**
   * Downloads the active global PNG shelf cleanly from any tab presenting the valid shelfToken.
   */
  async downloadShelfPng(shelfToken) {
    const shelf = await this.ensureHydrated();
    if (!shelf || shelf.shelfToken !== shelfToken) {
      return false;
    }
    const releaseLease = acquireOffscreenLease();
    try {
      await ensureOffscreenDocument();
      const requestId = generateToken("dlpng");
      const resp = await chrome.runtime.sendMessage({
        type: "OFFSCREEN_CREATE_PNG_BLOB_URL",
        requestId,
        pngBase64: shelf.pngBase64
      });
      if (!resp?.ok || !resp.url) {
        releaseLease();
        return false;
      }
      const extOrigin = new URL(chrome.runtime.getURL("")).origin;
      if (!isExtensionOwnedBlobUrl(resp.url, extOrigin)) {
        releaseLease();
        return false;
      }
      const downloadId = await chrome.downloads.download({
        url: resp.url,
        filename: sanitizePngFilename(shelf.filename),
        saveAs: false
      });
      const blobUrl = resp.url;
      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        void chrome.runtime.sendMessage({ type: "OFFSCREEN_REVOKE_URL", url: blobUrl }).catch(() => {
        }).finally(() => releaseLease());
      };
      const onChanged = (delta) => {
        if (delta.id === downloadId && delta.state && (delta.state.current === "complete" || delta.state.current === "interrupted")) {
          chrome.downloads.onChanged.removeListener(onChanged);
          cleanup();
        }
      };
      chrome.downloads.onChanged.addListener(onChanged);
      setTimeout(() => {
        chrome.downloads.onChanged.removeListener(onChanged);
        cleanup();
      }, 6e4);
      return true;
    } catch {
      releaseLease();
      return false;
    }
  }
};

// src/background/job-manager.ts
function generateSecureToken(prefix) {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return `${prefix}_${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}
var GifJobManager = class {
  jobs = /* @__PURE__ */ new Map();
  pendingModals = /* @__PURE__ */ new Map();
  pruneExpiredModalTokens() {
    const now = Date.now();
    for (const [token, session] of this.pendingModals) {
      if (session.expiresAt <= now) {
        this.pendingModals.delete(token);
      }
    }
  }
  async sendToTab(tabId, frameId, message) {
    try {
      return await chrome.tabs.sendMessage(tabId, message, { frameId });
    } catch {
      try {
        await chrome.scripting.executeScript({
          target: { tabId, frameIds: [frameId] },
          files: ["content.js"]
        });
        return await chrome.tabs.sendMessage(tabId, message, { frameId });
      } catch {
        return null;
      }
    }
  }
  async sendToOffscreen(message) {
    await ensureOffscreenDocument();
    await chrome.runtime.sendMessage(message);
  }
  notifyTabProgress(tabId, frameId, update) {
    void this.sendToTab(tabId, frameId, {
      type: "JOB_PROGRESS_UPDATE",
      update
    });
  }
  async inspectVideoInTab(tabId, frameId, fallbackSrcUrl, pageUrl) {
    const response = await this.sendToTab(tabId, frameId, {
      type: "INSPECT_RIGHT_CLICKED_VIDEO",
      fallbackSrcUrl
    });
    if (response && response.found) {
      return response;
    }
    return {
      found: Boolean(fallbackSrcUrl),
      srcUrl: fallbackSrcUrl,
      pageUrl: pageUrl ?? "",
      duration: 0,
      width: 640,
      height: 360,
      currentTime: 0,
      isBlob: Boolean(fallbackSrcUrl?.startsWith("blob:")),
      suggestedFilename: deriveGifFilename(fallbackSrcUrl, pageUrl)
    };
  }
  /**
   * Entry point for "Save as GIF" and "Save as GIF (Under 50MB)" context menu clicks.
   */
  async startInstantConversion(ctx, mode) {
    const tabId = ctx.tab.id;
    if (tabId === void 0) return;
    const frameId = ctx.info.frameId ?? 0;
    const fallbackSrc = ctx.info.srcUrl;
    const pageUrl = ctx.info.pageUrl ?? ctx.tab.url ?? "";
    const meta = await this.inspectVideoInTab(tabId, frameId, fallbackSrc, pageUrl);
    const { gifDefaults } = ctx.settings;
    const maxDur = gifDefaults.maxDurationSec > 0 ? gifDefaults.maxDurationSec : void 0;
    const duration = meta.duration > 0 ? meta.duration : void 0;
    let endTimeSec;
    if (duration && maxDur && duration > maxDur) {
      endTimeSec = maxDur;
    } else if (!duration && maxDur) {
      endTimeSec = maxDur;
    }
    const capMb = Math.max(1, Math.min(500, Math.round(gifDefaults.sizeCapMb || 50)));
    const filenameBase = meta.suggestedFilename.replace(/\.gif$/i, "");
    const filename = mode === "capped" ? sanitizeGifFilename(`${filenameBase}_under${capMb}mb`) : sanitizeGifFilename(filenameBase);
    const options = sanitizeGifOptions({
      fps: gifDefaults.fps,
      maxWidth: gifDefaults.maxWidth,
      maxColors: gifDefaults.maxColors,
      dither: gifDefaults.dither,
      startTimeSec: 0,
      endTimeSec,
      maxBytes: mode === "capped" ? Math.round(capMb * 1024 * 1024) : void 0,
      filename
    });
    await this.launchJob(tabId, frameId, meta.srcUrl ?? fallbackSrc, pageUrl, options);
  }
  /**
   * Entry point for "Save as GIF (Custom...)" context menu click.
   * Issues a single-use cryptographic token bound to this tab, frame, and inspected video URL.
   */
  async openCustomModal(ctx) {
    const tabId = ctx.tab.id;
    if (tabId === void 0) return;
    const frameId = ctx.info.frameId ?? 0;
    const fallbackSrc = ctx.info.srcUrl;
    const pageUrl = ctx.info.pageUrl ?? ctx.tab.url ?? "";
    const meta = await this.inspectVideoInTab(tabId, frameId, fallbackSrc, pageUrl);
    this.pruneExpiredModalTokens();
    const modalToken = generateSecureToken("modal");
    this.pendingModals.set(modalToken, {
      token: modalToken,
      tabId,
      frameId,
      srcUrl: meta.srcUrl ?? fallbackSrc,
      pageUrl,
      suggestedFilename: meta.suggestedFilename,
      expiresAt: Date.now() + MODAL_TOKEN_TTL_MS
    });
    await this.sendToTab(tabId, frameId, {
      type: "OPEN_CUSTOM_GIF_MODAL",
      modalToken,
      metadata: meta,
      settings: ctx.settings
    });
  }
  /**
   * Validates and consumes the single-use modalToken issued by `openCustomModal`,
   * ensuring content scripts cannot forge arbitrary conversions without a user context-menu click.
   */
  async startCustomJob(tabId, frameId, modalToken, rawOptions) {
    this.pruneExpiredModalTokens();
    if (typeof modalToken !== "string" || !modalToken) {
      return false;
    }
    const session = this.pendingModals.get(modalToken);
    if (!session || session.tabId !== tabId || session.frameId !== frameId || session.expiresAt <= Date.now()) {
      return false;
    }
    this.pendingModals.delete(modalToken);
    const sanitizedOptions = sanitizeGifOptions(rawOptions, session.suggestedFilename);
    await this.launchJob(
      tabId,
      frameId,
      session.srcUrl,
      session.pageUrl,
      sanitizedOptions
    );
    return true;
  }
  /**
   * Handles a chunked local video file dropped onto the exTools drop zone.
   * Preserves original dimensions (maxWidth: 0), enforces a strict 50mb max size,
   * converts locally with GPU/Web Workers, and auto-downloads the resulting gif.
   */
  handleDroppedVideoPort(port) {
    const tabId = port.sender?.tab?.id;
    const frameId = port.sender?.frameId ?? 0;
    if (tabId === void 0) {
      port.disconnect();
      return;
    }
    let activeJob = null;
    let totalBytes = 0;
    let receivedBytes = 0;
    let forwardChain = Promise.resolve();
    let ended = false;
    const failStream = (msg) => {
      if (activeJob) {
        this.failJob(activeJob.jobId, msg);
        activeJob = null;
      }
      try {
        port.disconnect();
      } catch {
      }
    };
    port.onMessage.addListener((raw) => {
      if (!raw || typeof raw !== "object") return;
      if (raw.type === "DROP_VIDEO_START") {
        if (activeJob) return;
        const declared = Number(raw.totalBytes);
        if (!Number.isFinite(declared) || declared <= 0 || declared > 300 * 1024 * 1024) {
          port.disconnect();
          return;
        }
        totalBytes = declared;
        const jobId = generateSecureToken("job");
        const safeFilename = sanitizeGifFilename(
          raw.filename.replace(/\.[a-z0-9]{1,6}$/i, ""),
          "dropped_video"
        );
        const options = {
          fps: 15,
          maxWidth: 0,
          // Original dimensions (adaptive optimizer only scales down if needed for <50mb)
          maxColors: 256,
          dither: true,
          startTimeSec: 0,
          endTimeSec: void 0,
          // Full dropped video
          maxBytes: 50 * 1024 * 1024,
          // Strict 50mb ceiling
          filename: safeFilename
        };
        const job = {
          jobId,
          tabId,
          frameId,
          options,
          pageUrl: port.sender?.url ?? "",
          triedInPageFallback: true,
          cancelled: false,
          releaseLease: acquireOffscreenLease()
        };
        activeJob = job;
        this.jobs.set(jobId, job);
        this.notifyTabProgress(tabId, frameId, {
          jobId,
          phase: "fetching",
          percent: 3,
          label: "Reading dropped video...",
          detail: `${safeFilename} \xB7 original size \xB7 under 50mb`
        });
        forwardChain = forwardChain.then(async () => {
          if (job.cancelled) return;
          await this.sendToOffscreen({
            type: "OFFSCREEN_STREAM_VIDEO_START",
            jobId,
            mimeType: raw.mimeType || "video/mp4",
            totalBytes,
            options
          });
        }).catch((err) => {
          failStream(err instanceof Error ? err.message : "Failed to initialize converter");
        });
        return;
      }
      if (raw.type === "DROP_VIDEO_CHUNK") {
        const job = activeJob;
        if (!job || job.cancelled || ended) return;
        const approxChunkBytes = Math.floor(raw.base64Chunk.length * 3 / 4);
        receivedBytes += approxChunkBytes;
        if (receivedBytes > 305 * 1024 * 1024) {
          failStream("Dropped video exceeds 300 mb limit.");
          return;
        }
        const pct = Math.min(9, Math.max(3, Math.round(3 + receivedBytes / Math.max(1, totalBytes) * 6)));
        this.notifyTabProgress(tabId, frameId, {
          jobId: job.jobId,
          phase: "fetching",
          percent: pct,
          label: "Loading dropped video...",
          detail: `${formatBytes(Math.min(receivedBytes, totalBytes))} / ${formatBytes(totalBytes)}`
        });
        forwardChain = forwardChain.then(async () => {
          if (job.cancelled) return;
          await this.sendToOffscreen({
            type: "OFFSCREEN_STREAM_VIDEO_CHUNK",
            jobId: job.jobId,
            base64Chunk: raw.base64Chunk
          });
        }).catch((err) => {
          failStream(err instanceof Error ? err.message : "Failed while transferring video");
        });
        return;
      }
      if (raw.type === "DROP_VIDEO_END") {
        const job = activeJob;
        if (!job || job.cancelled || ended) return;
        ended = true;
        forwardChain = forwardChain.then(async () => {
          if (job.cancelled) return;
          await this.sendToOffscreen({
            type: "OFFSCREEN_STREAM_VIDEO_END",
            jobId: job.jobId
          });
        }).catch((err) => {
          failStream(err instanceof Error ? err.message : "Failed to start gif conversion");
        });
      }
    });
    port.onDisconnect.addListener(() => {
      if (activeJob && !ended && !activeJob.cancelled) {
        this.cancelJob(activeJob.jobId, tabId);
      }
    });
  }
  async launchJob(tabId, frameId, srcUrl, pageUrl, options) {
    const jobId = generateSecureToken("job");
    const job = {
      jobId,
      tabId,
      frameId,
      options,
      srcUrl,
      pageUrl,
      triedInPageFallback: false,
      cancelled: false,
      releaseLease: acquireOffscreenLease()
    };
    this.jobs.set(jobId, job);
    const capLabel = options.maxBytes ? ` (under ${formatBytes(options.maxBytes)})` : "";
    this.notifyTabProgress(tabId, frameId, {
      jobId,
      phase: "starting",
      percent: 2,
      label: `Preparing gif conversion${capLabel}...`,
      detail: options.filename
    });
    if (isSafeHttpVideoUrl(srcUrl)) {
      try {
        const includeCredentials = isSameOriginUrl(srcUrl, pageUrl);
        await this.sendToOffscreen({
          type: "OFFSCREEN_CONVERT_VIDEO_URL",
          jobId,
          videoUrl: srcUrl,
          includeCredentials,
          options
        });
        return;
      } catch (err) {
        console.warn("[exTools] Direct offscreen dispatch failed:", err);
      }
    }
    await this.runInPageCaptureFallback(job);
  }
  async runInPageCaptureFallback(job) {
    if (job.cancelled) return;
    job.triedInPageFallback = true;
    this.notifyTabProgress(job.tabId, job.frameId, {
      jobId: job.jobId,
      phase: "capturing",
      percent: 6,
      label: "Capturing video stream from page...",
      detail: "Handling blob / MediaSource video"
    });
    const captureResp = await this.sendToTab(job.tabId, job.frameId, {
      type: "CAPTURE_VIDEO_IN_PAGE",
      jobId: job.jobId,
      options: job.options,
      fallbackSrcUrl: job.srcUrl
    });
    if (job.cancelled) return;
    if (!captureResp || !captureResp.ok || !captureResp.base64Data) {
      const errorMsg = captureResp?.error || "Could not access this video. It may be DRM-protected or blocked by the site.";
      this.failJob(job.jobId, errorMsg);
      return;
    }
    try {
      await this.sendToOffscreen({
        type: "OFFSCREEN_CONVERT_VIDEO_BASE64",
        jobId: job.jobId,
        mimeType: captureResp.mimeType || "video/webm",
        base64Data: captureResp.base64Data,
        options: job.options
      });
    } catch (err) {
      this.failJob(
        job.jobId,
        err instanceof Error ? err.message : "Failed to start GIF encoder"
      );
    }
  }
  handleOffscreenProgress(update) {
    const job = this.jobs.get(update.jobId);
    if (!job) return;
    if (job.cancelled && update.phase !== "cancelled") return;
    this.notifyTabProgress(job.tabId, job.frameId, update);
    if (update.phase === "cancelled") {
      job.releaseLease();
      this.jobs.delete(job.jobId);
    }
  }
  async handleOffscreenComplete(payload) {
    const job = this.jobs.get(payload.jobId);
    if (!job || job.cancelled) {
      if (isExtensionOwnedBlobUrl(payload.downloadUrl, new URL(chrome.runtime.getURL("")).origin)) {
        void this.sendToOffscreen({
          type: "OFFSCREEN_REVOKE_URL",
          url: payload.downloadUrl
        }).catch(() => {
        });
      }
      job?.releaseLease();
      this.jobs.delete(payload.jobId);
      return;
    }
    const extensionOrigin = new URL(chrome.runtime.getURL("")).origin;
    if (!isExtensionOwnedBlobUrl(payload.downloadUrl, extensionOrigin)) {
      this.failJob(job.jobId, "Blocked invalid download URL.");
      return;
    }
    const safeFilename = sanitizeGifFilename(job.options.filename);
    this.notifyTabProgress(job.tabId, job.frameId, {
      jobId: job.jobId,
      phase: "saving",
      percent: 98,
      label: "Saving gif...",
      detail: `${formatBytes(payload.bytes)} \xB7 ${payload.width}\xD7${payload.height}`
    });
    let leaseHandedToDownload = false;
    try {
      const downloadId = await chrome.downloads.download({
        url: payload.downloadUrl,
        filename: safeFilename,
        saveAs: false
      });
      leaseHandedToDownload = true;
      let cleaned = false;
      const revokeLater = () => {
        if (cleaned) return;
        cleaned = true;
        void this.sendToOffscreen({
          type: "OFFSCREEN_REVOKE_URL",
          url: payload.downloadUrl
        }).catch(() => {
        }).finally(() => job.releaseLease());
      };
      const onChanged = (delta) => {
        if (delta.id === downloadId && delta.state && (delta.state.current === "complete" || delta.state.current === "interrupted")) {
          chrome.downloads.onChanged.removeListener(onChanged);
          revokeLater();
        }
      };
      chrome.downloads.onChanged.addListener(onChanged);
      setTimeout(() => {
        chrome.downloads.onChanged.removeListener(onChanged);
        revokeLater();
      }, 6e4);
      await addRecentJob({
        id: payload.jobId,
        filename: safeFilename,
        bytes: payload.bytes,
        width: payload.width,
        height: payload.height,
        fps: payload.fps,
        frames: payload.frames,
        cappedToMb: payload.cappedToMb,
        createdAt: Date.now()
      });
      const capBadge = payload.cappedToMb ? ` \xB7 <${payload.cappedToMb}mb` : "";
      this.notifyTabProgress(job.tabId, job.frameId, {
        jobId: job.jobId,
        phase: "done",
        percent: 100,
        label: `Saved ${safeFilename}`,
        detail: `${formatBytes(payload.bytes)} \xB7 ${payload.width}\xD7${payload.height} \xB7 ${payload.fps} fps${capBadge}`,
        outputBytes: payload.bytes,
        filename: safeFilename
      });
    } catch (err) {
      this.failJob(
        job.jobId,
        err instanceof Error ? err.message : "Download failed"
      );
    } finally {
      if (!leaseHandedToDownload) {
        job.releaseLease();
      }
      this.jobs.delete(job.jobId);
    }
  }
  async handleOffscreenError(jobId, error) {
    const job = this.jobs.get(jobId);
    if (!job || job.cancelled) return;
    if (!job.triedInPageFallback) {
      await this.runInPageCaptureFallback(job);
      return;
    }
    this.failJob(jobId, error);
  }
  failJob(jobId, error) {
    const job = this.jobs.get(jobId);
    if (!job) return;
    this.notifyTabProgress(job.tabId, job.frameId, {
      jobId,
      phase: "error",
      percent: 0,
      label: "Gif conversion failed",
      error
    });
    job.releaseLease();
    this.jobs.delete(jobId);
  }
  /**
   * Cancels a job only when requested by the same tab that owns the job.
   */
  cancelJob(jobId, requestingTabId) {
    const job = this.jobs.get(jobId);
    if (!job) return false;
    if (requestingTabId !== void 0 && job.tabId !== requestingTabId) {
      return false;
    }
    job.cancelled = true;
    void this.sendToTab(job.tabId, job.frameId, {
      type: "CANCEL_IN_PAGE_CAPTURE",
      jobId
    });
    void this.sendToOffscreen({
      type: "OFFSCREEN_CANCEL_JOB",
      jobId
    }).catch(() => {
    });
    this.notifyTabProgress(job.tabId, job.frameId, {
      jobId,
      phase: "cancelled",
      percent: 0,
      label: "Conversion cancelled"
    });
    job.releaseLease();
    this.jobs.delete(jobId);
    return true;
  }
};

// src/background/index.ts
var jobManager = new GifJobManager();
var imageShelfManager = new ImageShelfManager();
var settingsWriteQueue = Promise.resolve();
var registry = createActionRegistry({
  videoToGif: {
    startInstantConversion: (ctx, mode) => jobManager.startInstantConversion(ctx, mode),
    openCustomModal: (ctx) => jobManager.openCustomModal(ctx)
  },
  imageShelf: {
    copyImageAsPng: (ctx) => imageShelfManager.copyImageAsPngFromContextMenu(ctx)
  }
});
async function syncMenusFromStorage() {
  const settings = await getSettings();
  await registry.rebuildContextMenus(settings);
}
chrome.runtime.onInstalled.addListener(() => {
  void syncMenusFromStorage();
});
chrome.runtime.onStartup.addListener(() => {
  void syncMenusFromStorage();
});
onSettingsChanged((nextSettings) => {
  void registry.rebuildContextMenus(nextSettings);
});
chrome.contextMenus.onClicked.addListener((info, tab) => {
  void (async () => {
    const settings = await getSettings();
    await registry.handleMenuClick(info, tab, settings);
  })();
});
chrome.tabs.onActivated.addListener(({ tabId }) => {
  void (async () => {
    try {
      const tab = await chrome.tabs.get(tabId);
      await imageShelfManager.syncShelfToTab(tabId, tab.url);
    } catch {
    }
  })();
});
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete" && tab.active) {
    void imageShelfManager.syncShelfToTab(tabId, tab.url);
  }
});
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== DROP_VIDEO_PORT_NAME) return;
  if (!port.sender || !isExtensionOwnSender(port.sender, chrome.runtime.id)) {
    port.disconnect();
    return;
  }
  jobManager.handleDroppedVideoPort(port);
});
chrome.runtime.onMessage.addListener(
  (rawMessage, sender, sendResponse) => {
    if (!rawMessage || typeof rawMessage !== "object") return false;
    const runtimeId = chrome.runtime.id;
    if (!isExtensionOwnSender(sender, runtimeId)) {
      return false;
    }
    const popupPrefix = chrome.runtime.getURL("popup/");
    const offscreenUrl = chrome.runtime.getURL("offscreen/offscreen.html");
    switch (rawMessage.type) {
      case "CONTEXT_TARGET_HINT": {
        if (sender.tab?.id === void 0) return false;
        void registry.setOverlayVideoMenuVisible(Boolean(rawMessage.hasOverlayVideo));
        return false;
      }
      case "START_CUSTOM_GIF_JOB": {
        const tabId = sender.tab?.id;
        const frameId = sender.frameId ?? 0;
        if (tabId === void 0) {
          sendResponse({ ok: false, error: "Invalid sender" });
          return false;
        }
        void jobManager.startCustomJob(tabId, frameId, rawMessage.modalToken, rawMessage.options).then((ok) => sendResponse({ ok }));
        return true;
      }
      case "CANCEL_JOB": {
        const tabId = sender.tab?.id;
        if (tabId === void 0) {
          sendResponse({ ok: false });
          return false;
        }
        const ok = jobManager.cancelJob(rawMessage.jobId, tabId);
        sendResponse({ ok });
        return false;
      }
      case "IMAGE_COPIED_BY_URL": {
        const tabId = sender.tab?.id;
        if (tabId === void 0) return false;
        const pageUrl = sender.url ?? sender.tab?.url ?? "";
        void imageShelfManager.handleCopiedImageUrl(
          tabId,
          pageUrl,
          rawMessage.imageUrl,
          rawMessage.suggestedFilename
        );
        return false;
      }
      case "IMAGE_COPIED_BASE64": {
        const tabId = sender.tab?.id;
        if (tabId === void 0) return false;
        void imageShelfManager.handleCopiedImageBase64(
          tabId,
          rawMessage.mimeType,
          rawMessage.base64Data,
          rawMessage.suggestedFilename,
          false
        );
        return false;
      }
      case "CHECK_CLIPBOARD_FOR_COPIED_IMAGE": {
        const tabId = sender.tab?.id;
        if (tabId === void 0) return false;
        void imageShelfManager.checkClipboardForCopiedImage(tabId, rawMessage.suggestedFilename).then((found) => sendResponse({ found }));
        return true;
      }
      case "GET_ACTIVE_IMAGE_SHELF": {
        if (sender.tab?.id === void 0 || (sender.frameId ?? 0) !== 0) {
          sendResponse({ payload: null });
          return false;
        }
        void imageShelfManager.getActiveShelf().then((payload) => sendResponse({ payload }));
        return true;
      }
      case "GET_DROP_ZONE_ENABLED": {
        if (sender.tab?.id === void 0 || (sender.frameId ?? 0) !== 0) {
          sendResponse({ enabled: false });
          return false;
        }
        void getSettings().then((s) => sendResponse({ enabled: s.enableVideoDropZone }));
        return true;
      }
      case "DOWNLOAD_SHELF_PNG": {
        if (sender.tab?.id === void 0) {
          sendResponse({ ok: false });
          return false;
        }
        void imageShelfManager.downloadShelfPng(rawMessage.shelfToken).then((ok) => sendResponse({ ok }));
        return true;
      }
      case "DISMISS_IMAGE_SHELF": {
        if (sender.tab?.id !== void 0) {
          void imageShelfManager.dismissShelf(rawMessage.shelfToken);
        }
        return false;
      }
      case "GET_POPUP_STATE": {
        if (!isPopupSender(sender, runtimeId, popupPrefix)) {
          return false;
        }
        void (async () => {
          const [settings, recentJobs] = await Promise.all([
            getSettings(),
            getRecentJobs()
          ]);
          const response = {
            settings,
            actions: registry.getDescriptors(settings),
            recentJobs
          };
          sendResponse(response);
        })();
        return true;
      }
      case "UPDATE_SETTINGS": {
        if (!isPopupSender(sender, runtimeId, popupPrefix)) {
          return false;
        }
        settingsWriteQueue = settingsWriteQueue.catch(() => {
        }).then(async () => {
          const updated = await saveSettings(rawMessage.patch);
          await registry.rebuildContextMenus(updated);
          sendResponse({
            settings: updated,
            actions: registry.getDescriptors(updated)
          });
        });
        return true;
      }
      case "RESET_SETTINGS": {
        if (!isPopupSender(sender, runtimeId, popupPrefix)) {
          return false;
        }
        settingsWriteQueue = settingsWriteQueue.catch(() => {
        }).then(async () => {
          const fresh = await resetSettings();
          await registry.rebuildContextMenus(fresh);
          sendResponse({
            settings: fresh,
            actions: registry.getDescriptors(fresh)
          });
        });
        return true;
      }
      case "OFFSCREEN_JOB_PROGRESS": {
        if (!isOffscreenSender(sender, runtimeId, offscreenUrl)) {
          return false;
        }
        jobManager.handleOffscreenProgress(rawMessage.update);
        return false;
      }
      case "OFFSCREEN_JOB_COMPLETE": {
        if (!isOffscreenSender(sender, runtimeId, offscreenUrl)) {
          return false;
        }
        void jobManager.handleOffscreenComplete(rawMessage);
        return false;
      }
      case "OFFSCREEN_JOB_ERROR": {
        if (!isOffscreenSender(sender, runtimeId, offscreenUrl)) {
          return false;
        }
        void jobManager.handleOffscreenError(rawMessage.jobId, rawMessage.error);
        return false;
      }
      case "OFFSCREEN_IMAGE_RESULT": {
        if (!isOffscreenSender(sender, runtimeId, offscreenUrl)) {
          return false;
        }
        imageShelfManager.handleOffscreenImageResult(rawMessage);
        return false;
      }
      default:
        return false;
    }
  }
);
