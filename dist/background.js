// src/actions/image-shelf/index.ts
function createImageShelfModule(handlers) {
  return {
    id: "image-shelf",
    name: "Image tools",
    description: "Pre-convert images to png or jpg and drag them out from the top right.",
    actions: [
      {
        id: "image-copy-png",
        getTitle: () => "Copy image as png",
        description: "Convert any image to png, copy it to your clipboard, and show a draggable thumbnail at the top right.",
        contexts: ["image"],
        defaultEnabled: true,
        execute: (ctx) => handlers.copyImageAsPng(ctx)
      },
      {
        id: "image-save-png",
        getTitle: () => "Save image as png",
        description: "Instantly convert any webp, avif, or jpg image to lossless png and download it locally.",
        contexts: ["image"],
        defaultEnabled: true,
        execute: (ctx) => handlers.saveImageAsFormat(ctx, "png")
      },
      {
        id: "image-save-jpg",
        getTitle: () => "Save image as jpg",
        description: "Instantly convert any webp, avif, or png image to high-quality jpg and download it locally.",
        contexts: ["image"],
        defaultEnabled: true,
        execute: (ctx) => handlers.saveImageAsFormat(ctx, "jpg")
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

// src/actions/utilities/index.ts
function createUtilitiesModule(handlers) {
  return {
    id: "quick-tools",
    name: "Quick tools",
    description: "Strip tracking parameters from links and sample colors on screen.",
    actions: [
      {
        id: "utility-clean-link",
        getTitle: () => "Copy clean link",
        description: "Copy a link or page url with utm, fbclid, gclid, and other tracking parameters stripped.",
        contexts: ["link", "page"],
        defaultEnabled: true,
        execute: (ctx) => handlers.copyCleanLink(ctx)
      },
      {
        id: "utility-pick-color",
        getTitle: () => "Pick color",
        description: "Sample any pixel color on screen with the native eyedropper and copy its hex code.",
        contexts: ["page", "image", "video", "frame"],
        defaultEnabled: true,
        execute: (ctx) => handlers.pickColor(ctx)
      }
    ]
  };
}

// src/actions/video-to-gif/index.ts
function createVideoToGifModule(handlers) {
  return {
    id: "video-to-gif",
    name: "Video to gif",
    description: "Right-click any video to convert to gif or grab the current frame.",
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
        description: "Open an interactive overlay to trim, change speed, reverse or boomerang, and tune quality or size cap.",
        contexts: ["video"],
        defaultEnabled: true,
        supportsOverlayVideo: true,
        execute: (ctx) => handlers.openCustomModal(ctx)
      },
      {
        id: "video-grab-frame",
        getTitle: () => "Grab video frame as png",
        description: "Capture the exact current video frame as a lossless png and open it in the draggable top-right dock.",
        contexts: ["video"],
        defaultEnabled: true,
        supportsOverlayVideo: true,
        execute: (ctx) => handlers.grabVideoFrame(ctx)
      }
    ]
  };
}

// src/actions/index.ts
function createActionRegistry(deps) {
  const registry2 = new ActionRegistry();
  registry2.registerModule(createVideoToGifModule(deps.videoToGif));
  registry2.registerModule(createImageShelfModule(deps.imageShelf));
  registry2.registerModule(createUtilitiesModule(deps.utilities));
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
var COLORS_STORAGE_KEY = "extools_colors_v1";
var LEGACY_SETTINGS_KEY = "contextcraft_settings_v1";
var MAX_HISTORY_ITEMS = 8;
var MAX_RECENT_COLORS = 6;
var WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
var VALID_PLAYBACK_MODES = /* @__PURE__ */ new Set(["normal", "reverse", "boomerang"]);
var DEFAULT_SETTINGS = {
  enabledActions: {
    "video-save-gif": true,
    "video-save-gif-capped": true,
    "video-save-gif-custom": true,
    "video-grab-frame": true,
    "image-copy-png": true,
    "image-save-png": true,
    "image-save-jpg": true,
    "utility-clean-link": true,
    "utility-pick-color": true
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
    autoDetectNativeCopy: true,
    compressCapMb: 10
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
  const speed = clampFloat(raw?.speed, 0.25, 4, 1);
  const rawMode = raw?.playbackMode;
  const playbackMode = typeof rawMode === "string" && VALID_PLAYBACK_MODES.has(rawMode) ? rawMode : "normal";
  return {
    fps: clampInt(raw?.fps, 5, 24, DEFAULT_SETTINGS.gifDefaults.fps),
    maxWidth: clampInt(raw?.maxWidth, 0, 1920, DEFAULT_SETTINGS.gifDefaults.maxWidth),
    maxColors: clampInt(raw?.maxColors, 16, 256, DEFAULT_SETTINGS.gifDefaults.maxColors),
    dither: typeof raw?.dither === "boolean" ? raw.dither : DEFAULT_SETTINGS.gifDefaults.dither,
    startTimeSec,
    endTimeSec,
    speed,
    playbackMode,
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
      autoDetectNativeCopy: typeof rawShelf?.autoDetectNativeCopy === "boolean" ? rawShelf.autoDetectNativeCopy : DEFAULT_SETTINGS.imageShelf.autoDetectNativeCopy,
      compressCapMb: clampInt(
        rawShelf?.compressCapMb,
        1,
        50,
        DEFAULT_SETTINGS.imageShelf.compressCapMb
      )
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
async function getRecentColors() {
  const result = await chrome.storage.local.get(COLORS_STORAGE_KEY);
  const list = result[COLORS_STORAGE_KEY];
  return Array.isArray(list) ? list : [];
}
async function addRecentColor(record) {
  const normalizedHex = record.hex.trim().toLowerCase();
  if (!/^#[0-9a-f]{6}$/i.test(normalizedHex)) {
    return await getRecentColors();
  }
  const existing = await getRecentColors();
  const nextRecord = {
    hex: normalizedHex,
    rgb: record.rgb.trim(),
    createdAt: record.createdAt || Date.now()
  };
  const updated = [
    nextRecord,
    ...existing.filter((c) => c.hex.toLowerCase() !== normalizedHex)
  ].slice(0, MAX_RECENT_COLORS);
  await chrome.storage.local.set({ [COLORS_STORAGE_KEY]: updated });
  return updated;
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
function sanitizeImageFilename(raw, ext = "png", fallback = "image") {
  const withoutExt = String(raw || "").replace(/\.(png|jpe?g|webp|avif|gif|bmp|svg)$/i, "");
  const base = sanitizeFilename(withoutExt, fallback);
  return `${base}.${ext}`;
}
function sanitizePngFilename(raw, fallback = "image") {
  return sanitizeImageFilename(raw, "png", fallback);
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
function deriveJpgFilename(srcUrl, pageUrl) {
  return `${deriveMediaStem(srcUrl, pageUrl, "image")}.jpg`;
}

// src/shared/url-cleaner.ts
var TRACKING_PREFIXES = [
  "utm_",
  "ga_",
  "hsa_",
  "pk_",
  "mtm_",
  "matomo_",
  "mc_",
  "oly_",
  "pd_rd_",
  "pf_rd_",
  "stm_",
  "vero_",
  "wicked",
  "_hs",
  "_ga",
  "_gl",
  "ns_",
  "at_"
];
var EXACT_TRACKING_PARAMS = /* @__PURE__ */ new Set([
  "fbclid",
  "gclid",
  "gbraid",
  "wbraid",
  "dclid",
  "msclkid",
  "yclid",
  "twclid",
  "ttclid",
  "li_fat_id",
  "epik",
  "igshid",
  "igsh",
  "si",
  "s_cid",
  "mkt_tok",
  "rb_clickid",
  "ref_src",
  "ref_url",
  "spm",
  "scm",
  "scid",
  "hsctatracking",
  "trk",
  "trkcampaign",
  "trackingid",
  "share_id",
  "share_source",
  "sender_device",
  "sender_web_id",
  "is_from_webapp",
  "web_id",
  "rdid",
  "share_url",
  "mibextid",
  "fb_action_ids",
  "fb_action_types",
  "fb_source",
  "fb_ref",
  "_kx",
  "icid",
  "irclickid",
  "irgwc",
  "guccounter",
  "guce_referrer",
  "guce_referrer_sig",
  "ncid",
  "cmpid",
  "cvid"
]);
var YOUTUBE_TRACKING_PARAMS = /* @__PURE__ */ new Set(["pp", "feature", "kw"]);
var TWITTER_TRACKING_PARAMS = /* @__PURE__ */ new Set(["s", "t"]);
var REDDIT_TRACKING_PARAMS = /* @__PURE__ */ new Set(["rdt", "context"]);
var AMAZON_TRACKING_PARAMS = /* @__PURE__ */ new Set([
  "ref",
  "ref_",
  "tag",
  "qid",
  "sr",
  "dib",
  "dib_tag",
  "crid",
  "sprefix",
  "keywords",
  "psc",
  "linkcode",
  "camp",
  "creative",
  "creativeasin",
  "ascsubtag",
  "content-id",
  "hvadid",
  "hvdev",
  "hvlocphy",
  "hvnetw",
  "hvqmt",
  "hvtargid",
  "hydadcr"
]);
function isAmazonHost(host) {
  return /(^|\.)amazon\.[a-z.]{2,}$/i.test(host);
}
function isYouTubeHost(host) {
  return /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i.test(host);
}
function isTwitterHost(host) {
  return /(^|\.)(x\.com|twitter\.com)$/i.test(host);
}
function isRedditHost(host) {
  return /(^|\.)reddit\.com$/i.test(host);
}
function shouldStripParam(key, host) {
  const lower = key.toLowerCase();
  if (EXACT_TRACKING_PARAMS.has(lower)) return true;
  for (const prefix of TRACKING_PREFIXES) {
    if (lower.startsWith(prefix)) return true;
  }
  if (isYouTubeHost(host) && YOUTUBE_TRACKING_PARAMS.has(lower)) return true;
  if (isTwitterHost(host) && TWITTER_TRACKING_PARAMS.has(lower)) return true;
  if (isRedditHost(host) && REDDIT_TRACKING_PARAMS.has(lower)) return true;
  if (isAmazonHost(host) && AMAZON_TRACKING_PARAMS.has(lower)) return true;
  return false;
}
function cleanTrackingUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return {
      cleanUrl: rawUrl,
      removedCount: 0,
      removedParams: [],
      changed: false
    };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      cleanUrl: rawUrl,
      removedCount: 0,
      removedParams: [],
      changed: false
    };
  }
  const host = parsed.hostname.toLowerCase();
  const removedParams = [];
  if (isAmazonHost(host) && /\/ref=[^/]+/i.test(parsed.pathname)) {
    parsed.pathname = parsed.pathname.replace(/\/ref=[^/]+.*$/i, "");
    removedParams.push("ref");
  }
  const keysToDelete = [];
  for (const [key] of parsed.searchParams.entries()) {
    if (shouldStripParam(key, host)) {
      keysToDelete.push(key);
    }
  }
  const seenDeleted = /* @__PURE__ */ new Set();
  for (const key of keysToDelete) {
    if (!seenDeleted.has(key)) {
      seenDeleted.add(key);
      parsed.searchParams.delete(key);
      removedParams.push(key);
    }
  }
  const cleanUrl = parsed.toString();
  return {
    cleanUrl,
    removedCount: removedParams.length,
    removedParams,
    changed: removedParams.length > 0 && cleanUrl !== rawUrl
  };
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
var SESSION_SHELF_STACK_KEY = "extools_shelf_stack_v2";
var LEGACY_SESSION_SHELF_KEY = "extools_active_shelf_v1";
var MAX_SHELF_ITEMS = 5;
var MAX_SESSION_STORE_BASE64_CHARS = 72e5;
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
  shelfItems = [];
  activeToken = null;
  hydratedFromSession = false;
  lastClipboardFingerprint = null;
  getStateSnapshot() {
    const active = this.activeToken && this.shelfItems.some((item) => item.shelfToken === this.activeToken) ? this.activeToken : this.shelfItems[0]?.shelfToken ?? null;
    this.activeToken = active;
    return {
      items: this.shelfItems.slice(0, MAX_SHELF_ITEMS),
      activeToken: active
    };
  }
  async ensureHydrated() {
    if (this.shelfItems.length > 0) return this.getStateSnapshot();
    if (this.hydratedFromSession) return this.getStateSnapshot();
    this.hydratedFromSession = true;
    try {
      if (chrome.storage?.session) {
        const res = await chrome.storage.session.get([
          SESSION_SHELF_STACK_KEY,
          LEGACY_SESSION_SHELF_KEY
        ]);
        const stack = res[SESSION_SHELF_STACK_KEY];
        if (stack && Array.isArray(stack.items) && stack.items.length > 0) {
          this.shelfItems = stack.items.filter((item) => item && typeof item.shelfToken === "string" && Boolean(item.pngBase64)).slice(0, MAX_SHELF_ITEMS);
          this.activeToken = stack.activeToken ?? this.shelfItems[0]?.shelfToken ?? null;
        } else {
          const legacy = res[LEGACY_SESSION_SHELF_KEY];
          if (legacy && typeof legacy.shelfToken === "string" && legacy.pngBase64) {
            this.shelfItems = [legacy];
            this.activeToken = legacy.shelfToken;
          }
        }
      }
    } catch {
    }
    return this.getStateSnapshot();
  }
  async persistShelf() {
    this.hydratedFromSession = true;
    try {
      if (!chrome.storage?.session) return;
      if (this.shelfItems.length === 0) {
        await chrome.storage.session.remove([SESSION_SHELF_STACK_KEY, LEGACY_SESSION_SHELF_KEY]);
        return;
      }
      const storable = [];
      let totalChars = 0;
      for (const item of this.shelfItems.slice(0, MAX_SHELF_ITEMS)) {
        if (totalChars + item.pngBase64.length > MAX_SESSION_STORE_BASE64_CHARS) {
          if (storable.length === 0) {
            await chrome.storage.session.remove([SESSION_SHELF_STACK_KEY, LEGACY_SESSION_SHELF_KEY]);
            return;
          }
          break;
        }
        storable.push(item);
        totalChars += item.pngBase64.length;
      }
      const activeToken = this.activeToken && storable.some((i) => i.shelfToken === this.activeToken) ? this.activeToken : storable[0]?.shelfToken ?? null;
      await chrome.storage.session.set({
        [SESSION_SHELF_STACK_KEY]: {
          items: storable,
          activeToken
        }
      });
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
  /**
   * Releases per-tab rate-limit tracking when a tab closes to prevent unbounded Map growth.
   */
  handleTabRemoved(tabId) {
    this.tabInFlight.delete(tabId);
    this.tabLastTrigger.delete(tabId);
  }
  isScriptableUrl(url) {
    if (!url) return false;
    return /^https?:\/\//i.test(url) || /^file:\/\//i.test(url);
  }
  async sendToFrame(tabId, frameId, message, allowInject = true) {
    try {
      return await chrome.tabs.sendMessage(tabId, message, { frameId });
    } catch {
      if (!allowInject) return null;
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
  async sendToTopFrame(tabId, message, allowInject = true) {
    await this.sendToFrame(tabId, 0, message, allowInject);
  }
  notifyToast(tabId, update) {
    void this.sendToTopFrame(tabId, {
      type: "JOB_PROGRESS_UPDATE",
      update
    });
  }
  async broadcastToAllTabs(message) {
    try {
      const tabs = await chrome.tabs.query({});
      await Promise.all(
        tabs.filter((t) => t.id !== void 0 && this.isScriptableUrl(t.url)).map((t) => this.sendToTopFrame(t.id, message, false))
      );
    } catch {
    }
  }
  async callOffscreenImage(requestId, message, timeoutMs = 25e3) {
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
        resolve({ ok: false, error: "Image operation timed out" });
      }, timeoutMs);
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
  async downloadBase64File(base64Data, mimeType, filename) {
    const releaseLease = acquireOffscreenLease();
    try {
      await ensureOffscreenDocument();
      const requestId = generateToken("dlimg");
      const resp = await chrome.runtime.sendMessage({
        type: "OFFSCREEN_CREATE_PNG_BLOB_URL",
        requestId,
        pngBase64: base64Data,
        mimeType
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
        filename,
        saveAs: false
      });
      const blobUrl = resp.url;
      let cleaned = false;
      let fallbackTimer = null;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        if (fallbackTimer !== null) {
          clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
        chrome.downloads.onChanged.removeListener(onChanged);
        void chrome.runtime.sendMessage({ type: "OFFSCREEN_REVOKE_URL", url: blobUrl }).catch(() => {
        }).finally(() => releaseLease());
      };
      const onChanged = (delta) => {
        if (delta.id === downloadId && delta.state && (delta.state.current === "complete" || delta.state.current === "interrupted")) {
          cleanup();
        }
      };
      chrome.downloads.onChanged.addListener(onChanged);
      fallbackTimer = setTimeout(cleanup, 6e4);
      return true;
    } catch {
      releaseLease();
      return false;
    }
  }
  async activateGlobalShelf(sourceTabId, res, filename, writeToClipboard) {
    if (!res.ok || !res.pngBase64 || !res.width || !res.height || !res.bytes) {
      return null;
    }
    await this.ensureHydrated();
    if (res.fingerprint) {
      this.lastClipboardFingerprint = res.fingerprint;
    }
    const safeFilename = sanitizePngFilename(filename);
    const existingIdx = res.fingerprint ? this.shelfItems.findIndex((item) => item.fingerprint === res.fingerprint) : -1;
    let payload;
    if (existingIdx >= 0) {
      payload = this.shelfItems[existingIdx];
      this.shelfItems.splice(existingIdx, 1);
      this.shelfItems.unshift(payload);
    } else {
      payload = {
        shelfToken: generateToken("shelf"),
        pngBase64: res.pngBase64,
        width: res.width,
        height: res.height,
        bytes: res.bytes,
        filename: safeFilename,
        fingerprint: res.fingerprint
      };
      this.shelfItems = [payload, ...this.shelfItems].slice(0, MAX_SHELF_ITEMS);
    }
    this.activeToken = payload.shelfToken;
    await this.persistShelf();
    const state = this.getStateSnapshot();
    await this.sendToTopFrame(sourceTabId, {
      type: "SHOW_IMAGE_SHELF",
      state,
      writeToClipboard
    });
    return payload;
  }
  /**
   * Returns the active global PNG stack state so newly loaded tabs render it immediately.
   */
  async getActiveShelfState() {
    return await this.ensureHydrated();
  }
  /**
   * Called on tab activation or navigation so the persistent PNG shelf follows the user between tabs.
   */
  async syncShelfToTab(tabId, tabUrl) {
    const state = await this.ensureHydrated();
    if (state.items.length === 0) return;
    if (tabUrl && !this.isScriptableUrl(tabUrl)) return;
    await this.sendToTopFrame(
      tabId,
      {
        type: "SHOW_IMAGE_SHELF",
        state,
        writeToClipboard: false
      },
      true
    );
  }
  /**
   * Switches which thumbnail in the stack is active for dragging/downloading.
   */
  async selectShelfItem(shelfToken) {
    await this.ensureHydrated();
    if (!this.shelfItems.some((i) => i.shelfToken === shelfToken)) return;
    this.activeToken = shelfToken;
    await this.persistShelf();
    await this.broadcastToAllTabs({
      type: "SHOW_IMAGE_SHELF",
      state: this.getStateSnapshot(),
      writeToClipboard: false
    });
  }
  /**
   * Dismisses one item from the stack everywhere; promotes the next item if any remain.
   */
  async dismissShelf(shelfToken) {
    await this.ensureHydrated();
    const idx = this.shelfItems.findIndex((i) => i.shelfToken === shelfToken);
    if (idx < 0) return;
    this.shelfItems.splice(idx, 1);
    if (this.activeToken === shelfToken) {
      this.activeToken = this.shelfItems[0]?.shelfToken ?? null;
    }
    await this.persistShelf();
    if (this.shelfItems.length > 0) {
      await this.broadcastToAllTabs({
        type: "SHOW_IMAGE_SHELF",
        state: this.getStateSnapshot(),
        writeToClipboard: false
      });
    } else {
      await this.broadcastToAllTabs({
        type: "HIDE_IMAGE_SHELF",
        shelfToken
      });
    }
  }
  /**
   * Clears all stacked PNG items across every tab.
   */
  async clearAllShelf() {
    await this.ensureHydrated();
    this.shelfItems = [];
    this.activeToken = null;
    await this.persistShelf();
    await this.broadcastToAllTabs({ type: "HIDE_IMAGE_SHELF" });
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
      includeCredentials: isSameOriginUrl(imageUrl, pageUrl),
      format: "png"
    });
    await this.activateGlobalShelf(tabId, res, filename, true);
  }
  /**
   * Triggered by right-click -> "Save image as png" or "Save image as jpg".
   */
  async saveImageAsFormatFromContextMenu(ctx, format) {
    const tabId = ctx.tab.id;
    const imageUrl = ctx.info.srcUrl;
    if (tabId === void 0 || !imageUrl) return;
    const pageUrl = ctx.info.pageUrl ?? ctx.tab.url ?? "";
    const filename = format === "jpg" ? deriveJpgFilename(imageUrl, pageUrl) : derivePngFilename(imageUrl, pageUrl);
    const toastId = generateToken("imgsave");
    this.notifyToast(tabId, {
      jobId: toastId,
      category: "image",
      phase: "encoding",
      percent: 30,
      label: `Converting image to ${format}...`,
      detail: filename
    });
    let res;
    if (imageUrl.startsWith("data:image/")) {
      const comma = imageUrl.indexOf(",");
      if (comma <= 0) return;
      const mime = imageUrl.slice(5, comma).split(";")[0] || "image/png";
      const base64Data = imageUrl.slice(comma + 1);
      const requestId = generateToken("imgfmt");
      res = await this.callOffscreenImage(requestId, {
        type: "OFFSCREEN_CONVERT_IMAGE_BASE64",
        requestId,
        mimeType: mime,
        base64Data,
        format
      });
    } else if (isSafeHttpUrl(imageUrl)) {
      const requestId = generateToken("imgfmt");
      res = await this.callOffscreenImage(requestId, {
        type: "OFFSCREEN_CONVERT_IMAGE_URL",
        requestId,
        imageUrl,
        includeCredentials: isSameOriginUrl(imageUrl, pageUrl),
        format
      });
    } else {
      this.notifyToast(tabId, {
        jobId: toastId,
        category: "image",
        phase: "error",
        percent: 0,
        label: "Could not save image",
        error: "Unsupported image url protocol."
      });
      return;
    }
    if (!res.ok || !res.pngBase64 || !res.bytes) {
      this.notifyToast(tabId, {
        jobId: toastId,
        category: "image",
        phase: "error",
        percent: 0,
        label: `Failed to save as ${format}`,
        error: res.error || "Could not decode image."
      });
      return;
    }
    const mimeType = res.mimeType || (format === "jpg" ? "image/jpeg" : "image/png");
    const safeFilename = sanitizeImageFilename(filename, format);
    const ok = await this.downloadBase64File(res.pngBase64, mimeType, safeFilename);
    if (!ok) {
      this.notifyToast(tabId, {
        jobId: toastId,
        category: "image",
        phase: "error",
        percent: 0,
        label: "Download failed",
        error: "Could not save converted image."
      });
      return;
    }
    this.notifyToast(tabId, {
      jobId: toastId,
      category: "image",
      phase: "done",
      percent: 100,
      label: `Saved ${safeFilename}`,
      detail: `${formatBytes(res.bytes)} \xB7 ${res.width ?? 0}\xD7${res.height ?? 0}`,
      outputBytes: res.bytes,
      filename: safeFilename
    });
  }
  /**
   * Triggered by right-click on video -> "Grab video frame as png".
   * Grabs exact paused/current frame locally and opens it in the draggable PNG dock.
   */
  async grabVideoFrameFromContextMenu(ctx) {
    const tabId = ctx.tab.id;
    if (tabId === void 0) return;
    const frameId = ctx.info.frameId ?? 0;
    const fallbackSrc = ctx.info.srcUrl;
    const pageUrl = ctx.info.pageUrl ?? ctx.tab.url ?? "";
    const toastId = generateToken("vframe");
    const captured = await this.sendToFrame(
      tabId,
      frameId,
      {
        type: "CAPTURE_VIDEO_FRAME_IN_PAGE",
        fallbackSrcUrl: fallbackSrc
      },
      true
    );
    if (captured?.ok && captured.pngBase64) {
      const requestId = generateToken("framepng");
      const res = await this.callOffscreenImage(requestId, {
        type: "OFFSCREEN_CONVERT_IMAGE_BASE64",
        requestId,
        mimeType: "image/png",
        base64Data: captured.pngBase64,
        format: "png"
      });
      const filename = captured.suggestedFilename || derivePngFilename(captured.srcUrl ?? fallbackSrc, pageUrl);
      const item = await this.activateGlobalShelf(tabId, res, filename, true);
      if (item) {
        this.notifyToast(tabId, {
          jobId: toastId,
          category: "frame",
          phase: "done",
          percent: 100,
          label: "Grabbed video frame as png",
          detail: `${item.width}\xD7${item.height} \xB7 ${formatBytes(item.bytes)} \xB7 ready in dock`
        });
        return;
      }
    }
    const videoUrl = captured?.srcUrl ?? fallbackSrc;
    if (isSafeHttpVideoUrl(videoUrl)) {
      this.notifyToast(tabId, {
        jobId: toastId,
        category: "frame",
        phase: "capturing",
        percent: 35,
        label: "Grabbing video frame...",
        detail: "Extracting lossless png locally"
      });
      const requestId = generateToken("offframe");
      const res = await this.callOffscreenImage(
        requestId,
        {
          type: "OFFSCREEN_CAPTURE_VIDEO_FRAME",
          requestId,
          videoUrl,
          includeCredentials: isSameOriginUrl(videoUrl, pageUrl),
          timeSec: captured?.currentTime ?? 0
        },
        3e4
      );
      if (res.ok && res.pngBase64) {
        const filename = captured?.suggestedFilename || derivePngFilename(videoUrl, pageUrl);
        const item = await this.activateGlobalShelf(tabId, res, filename, true);
        if (item) {
          this.notifyToast(tabId, {
            jobId: toastId,
            category: "frame",
            phase: "done",
            percent: 100,
            label: "Grabbed video frame as png",
            detail: `${item.width}\xD7${item.height} \xB7 ${formatBytes(item.bytes)} \xB7 ready in dock`
          });
          return;
        }
      }
    }
    this.notifyToast(tabId, {
      jobId: toastId,
      category: "frame",
      phase: "error",
      percent: 0,
      label: "Could not grab video frame",
      error: captured?.error || "Video frame is protected or unavailable. Try pausing the video first."
    });
  }
  /**
   * Triggered when a local image file is dropped onto the floating drop zone.
   *  - 'png': converts to lossless PNG, adds to top-right draggable dock, and auto-downloads.
   *  - 'compress': adaptively compresses under settings.imageShelf.compressCapMb and auto-downloads.
   */
  async handleDroppedImage(tabId, mode, mimeType, base64Data, filename) {
    const settings = await getSettings();
    const toastId = generateToken("dropimg");
    const capMb = Math.max(1, Math.min(50, Math.round(settings.imageShelf.compressCapMb || 10)));
    this.notifyToast(tabId, {
      jobId: toastId,
      category: "image",
      phase: "encoding",
      percent: 35,
      label: mode === "compress" ? `Compressing image under ${capMb}mb...` : "Converting image to png...",
      detail: filename
    });
    const requestId = generateToken("dimg");
    const res = mode === "compress" ? await this.callOffscreenImage(requestId, {
      type: "OFFSCREEN_COMPRESS_IMAGE_BASE64",
      requestId,
      mimeType,
      base64Data,
      maxBytes: capMb * 1024 * 1024
    }) : await this.callOffscreenImage(requestId, {
      type: "OFFSCREEN_CONVERT_IMAGE_BASE64",
      requestId,
      mimeType,
      base64Data,
      format: "png"
    });
    if (!res.ok || !res.pngBase64 || !res.bytes) {
      this.notifyToast(tabId, {
        jobId: toastId,
        category: "image",
        phase: "error",
        percent: 0,
        label: "Image processing failed",
        error: res.error || "Could not decode dropped image."
      });
      return;
    }
    if (mode === "png") {
      const safeFilename2 = sanitizePngFilename(filename);
      await this.activateGlobalShelf(tabId, res, safeFilename2, false);
      await this.downloadBase64File(res.pngBase64, "image/png", safeFilename2);
      this.notifyToast(tabId, {
        jobId: toastId,
        category: "image",
        phase: "done",
        percent: 100,
        label: `Converted ${safeFilename2}`,
        detail: `${res.width ?? 0}\xD7${res.height ?? 0} \xB7 ${formatBytes(res.bytes)} \xB7 saved & added to dock`,
        outputBytes: res.bytes,
        filename: safeFilename2
      });
      return;
    }
    const outExt = res.ext ?? "jpg";
    const outMime = res.mimeType ?? (outExt === "webp" ? "image/webp" : "image/jpeg");
    const stem = filename.replace(/\.[a-z0-9]{1,6}$/i, "");
    const safeFilename = sanitizeImageFilename(`${stem}_under${capMb}mb`, outExt);
    const saved = await this.downloadBase64File(res.pngBase64, outMime, safeFilename);
    if (!saved) {
      this.notifyToast(tabId, {
        jobId: toastId,
        category: "image",
        phase: "error",
        percent: 0,
        label: "Download failed",
        error: "Could not save compressed image."
      });
      return;
    }
    const origNote = res.originalBytes ? `${formatBytes(res.originalBytes)} \u2192 ` : "";
    this.notifyToast(tabId, {
      jobId: toastId,
      category: "image",
      phase: "done",
      percent: 100,
      label: `Compressed ${safeFilename}`,
      detail: `${origNote}${formatBytes(res.bytes)} \xB7 ${res.width ?? 0}\xD7${res.height ?? 0}`,
      outputBytes: res.bytes,
      filename: safeFilename
    });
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
        includeCredentials: isSameOriginUrl(imageUrl, pageUrl),
        format: "png"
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
        base64Data,
        format: "png"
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
   * Downloads any PNG item in the global stack matching shelfToken.
   */
  async downloadShelfPng(shelfToken) {
    await this.ensureHydrated();
    const item = this.shelfItems.find((i) => i.shelfToken === shelfToken);
    if (!item) {
      return false;
    }
    return await this.downloadBase64File(
      item.pngBase64,
      "image/png",
      sanitizePngFilename(item.filename)
    );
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
      detail: "Capturing stream video"
    });
    const captureResp = await this.sendToTab(job.tabId, job.frameId, {
      type: "CAPTURE_VIDEO_IN_PAGE",
      jobId: job.jobId,
      options: job.options,
      fallbackSrcUrl: job.srcUrl
    });
    if (job.cancelled) return;
    if (!captureResp || !captureResp.ok || !captureResp.base64Data) {
      const errorMsg = captureResp?.error || "Could not access this video. It may be protected or blocked by the site.";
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
        err instanceof Error ? err.message : "Failed to start gif encoder"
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
      let fallbackTimer = null;
      const revokeLater = () => {
        if (cleaned) return;
        cleaned = true;
        if (fallbackTimer !== null) {
          clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
        chrome.downloads.onChanged.removeListener(onChanged);
        void this.sendToOffscreen({
          type: "OFFSCREEN_REVOKE_URL",
          url: payload.downloadUrl
        }).catch(() => {
        }).finally(() => job.releaseLease());
      };
      const onChanged = (delta) => {
        if (delta.id === downloadId && delta.state && (delta.state.current === "complete" || delta.state.current === "interrupted")) {
          revokeLater();
        }
      };
      chrome.downloads.onChanged.addListener(onChanged);
      fallbackTimer = setTimeout(revokeLater, 6e4);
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
   * Cancels active jobs and clears pending modal tokens when a tab closes.
   */
  handleTabRemoved(tabId) {
    for (const [token, session] of this.pendingModals) {
      if (session.tabId === tabId) {
        this.pendingModals.delete(token);
      }
    }
    for (const [jobId, job] of this.jobs) {
      if (job.tabId === tabId) {
        this.cancelJob(jobId, tabId);
      }
    }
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
async function sendToTopFrameWithInject(tabId, message) {
  try {
    await chrome.tabs.sendMessage(tabId, message, { frameId: 0 });
  } catch {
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
async function handleCopyCleanLink(ctx) {
  const tabId = ctx.tab.id;
  if (tabId === void 0) return;
  const targetUrl = ctx.info.linkUrl || ctx.info.pageUrl || ctx.tab.url;
  if (!targetUrl) return;
  const result = cleanTrackingUrl(targetUrl);
  const label = result.changed ? `Copied clean link \xB7 removed ${result.removedCount} tracker${result.removedCount === 1 ? "" : "s"}` : "Link already clean \xB7 copied";
  const detail = result.changed ? `Stripped ${result.removedParams.slice(0, 4).join(", ")}${result.removedParams.length > 4 ? "\u2026" : ""}` : result.cleanUrl;
  await sendToTopFrameWithInject(tabId, {
    type: "COPY_TEXT_TO_CLIPBOARD",
    text: result.cleanUrl,
    label,
    detail,
    category: "link"
  });
}
async function handlePickColor(ctx) {
  const tabId = ctx.tab.id;
  if (tabId === void 0) return;
  await sendToTopFrameWithInject(tabId, {
    type: "OPEN_EYE_DROPPER"
  });
}
var registry = createActionRegistry({
  videoToGif: {
    startInstantConversion: (ctx, mode) => jobManager.startInstantConversion(ctx, mode),
    openCustomModal: (ctx) => jobManager.openCustomModal(ctx),
    grabVideoFrame: (ctx) => imageShelfManager.grabVideoFrameFromContextMenu(ctx)
  },
  imageShelf: {
    copyImageAsPng: (ctx) => imageShelfManager.copyImageAsPngFromContextMenu(ctx),
    saveImageAsFormat: (ctx, format) => imageShelfManager.saveImageAsFormatFromContextMenu(ctx, format)
  },
  utilities: {
    copyCleanLink: handleCopyCleanLink,
    pickColor: handlePickColor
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
chrome.tabs.onRemoved.addListener((tabId) => {
  imageShelfManager.handleTabRemoved(tabId);
  jobManager.handleTabRemoved(tabId);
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
      case "DROP_IMAGE_BASE64": {
        const tabId = sender.tab?.id;
        if (tabId === void 0) return false;
        void imageShelfManager.handleDroppedImage(
          tabId,
          rawMessage.mode,
          rawMessage.mimeType,
          rawMessage.base64Data,
          rawMessage.filename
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
          sendResponse({ state: { items: [], activeToken: null } });
          return false;
        }
        void imageShelfManager.getActiveShelfState().then((state) => sendResponse({ state }));
        return true;
      }
      case "GET_DROP_ZONE_CONFIG": {
        if (sender.tab?.id === void 0 || (sender.frameId ?? 0) !== 0) {
          sendResponse({ enabled: false, imageCompressCapMb: 10 });
          return false;
        }
        void getSettings().then(
          (s) => sendResponse({
            enabled: s.enableVideoDropZone,
            imageCompressCapMb: s.imageShelf.compressCapMb
          })
        );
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
      case "SELECT_SHELF_ITEM": {
        if (sender.tab?.id !== void 0) {
          void imageShelfManager.selectShelfItem(rawMessage.shelfToken);
        }
        return false;
      }
      case "DISMISS_IMAGE_SHELF": {
        if (sender.tab?.id !== void 0) {
          void imageShelfManager.dismissShelf(rawMessage.shelfToken);
        }
        return false;
      }
      case "CLEAR_ALL_IMAGE_SHELF": {
        if (sender.tab?.id !== void 0) {
          void imageShelfManager.clearAllShelf();
        }
        return false;
      }
      case "COLOR_PICKED": {
        const isAllowed = sender.tab?.id !== void 0 || isPopupSender(sender, runtimeId, popupPrefix);
        if (!isAllowed) {
          sendResponse({ ok: false });
          return false;
        }
        void addRecentColor({
          hex: rawMessage.hex,
          rgb: rawMessage.rgb,
          createdAt: Date.now()
        }).then((recentColors) => sendResponse({ ok: true, recentColors }));
        return true;
      }
      case "GET_POPUP_STATE": {
        if (!isPopupSender(sender, runtimeId, popupPrefix)) {
          return false;
        }
        void (async () => {
          const [settings, recentJobs, recentColors] = await Promise.all([
            getSettings(),
            getRecentJobs(),
            getRecentColors()
          ]);
          const response = {
            settings,
            actions: registry.getDescriptors(settings),
            recentJobs,
            recentColors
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
