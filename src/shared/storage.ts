import type { ExtensionSettings, GifConversionOptions, RecentJobRecord } from './types.js';

export const SETTINGS_STORAGE_KEY = 'contextcraft_settings_v1';
export const HISTORY_STORAGE_KEY = 'contextcraft_history_v1';
export const MAX_HISTORY_ITEMS = 8;

const WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

export const DEFAULT_SETTINGS: ExtensionSettings = {
  enabledActions: {
    'video-save-gif': true,
    'video-save-gif-capped': true,
    'video-save-gif-custom': true,
  },
  gifDefaults: {
    fps: 15,
    maxWidth: 640,
    maxColors: 256,
    dither: true,
    maxDurationSec: 30,
    sizeCapMb: 50,
  },
  detectOverlayVideos: true,
};

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function clampFloat(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function sanitizeGifOptions(
  raw: Partial<GifConversionOptions> | null | undefined,
  fallbackFilename = 'clip.gif'
): GifConversionOptions {
  const startTimeSec = clampFloat(raw?.startTimeSec, 0, 36000, 0);
  let endTimeSec: number | undefined;
  if (raw?.endTimeSec !== undefined && Number.isFinite(Number(raw.endTimeSec))) {
    const clampedEnd = clampFloat(raw.endTimeSec, startTimeSec + 0.1, startTimeSec + 300, startTimeSec + 30);
    endTimeSec = clampedEnd;
  }

  let maxBytes: number | undefined;
  if (raw?.maxBytes !== undefined && Number.isFinite(Number(raw.maxBytes)) && Number(raw.maxBytes) > 0) {
    maxBytes = clampInt(raw.maxBytes, 10_000, 500 * 1024 * 1024, 50 * 1024 * 1024);
  }

  return {
    fps: clampInt(raw?.fps, 5, 24, DEFAULT_SETTINGS.gifDefaults.fps),
    maxWidth: clampInt(raw?.maxWidth, 0, 1920, DEFAULT_SETTINGS.gifDefaults.maxWidth),
    maxColors: clampInt(raw?.maxColors, 16, 256, DEFAULT_SETTINGS.gifDefaults.maxColors),
    dither: typeof raw?.dither === 'boolean' ? raw.dither : DEFAULT_SETTINGS.gifDefaults.dither,
    startTimeSec,
    endTimeSec,
    maxBytes,
    filename: sanitizeGifFilename(raw?.filename ?? fallbackFilename),
  };
}

export function mergeSettings(
  stored?: Partial<ExtensionSettings> | null
): ExtensionSettings {
  if (!stored || typeof stored !== 'object') {
    return structuredClone(DEFAULT_SETTINGS);
  }

  const rawActions = stored.enabledActions;
  const enabledActions: Record<string, boolean> = { ...DEFAULT_SETTINGS.enabledActions };
  if (rawActions && typeof rawActions === 'object') {
    for (const [k, v] of Object.entries(rawActions)) {
      if (typeof v === 'boolean' && /^[a-z0-9_-]{1,64}$/i.test(k)) {
        enabledActions[k] = v;
      }
    }
  }

  const rawGif = stored.gifDefaults;
  return {
    enabledActions,
    gifDefaults: {
      fps: clampInt(rawGif?.fps, 5, 24, DEFAULT_SETTINGS.gifDefaults.fps),
      maxWidth: clampInt(rawGif?.maxWidth, 0, 1920, DEFAULT_SETTINGS.gifDefaults.maxWidth),
      maxColors: clampInt(rawGif?.maxColors, 16, 256, DEFAULT_SETTINGS.gifDefaults.maxColors),
      dither:
        typeof rawGif?.dither === 'boolean'
          ? rawGif.dither
          : DEFAULT_SETTINGS.gifDefaults.dither,
      maxDurationSec: clampInt(
        rawGif?.maxDurationSec,
        0,
        300,
        DEFAULT_SETTINGS.gifDefaults.maxDurationSec
      ),
      sizeCapMb: clampInt(rawGif?.sizeCapMb, 1, 500, DEFAULT_SETTINGS.gifDefaults.sizeCapMb),
    },
    detectOverlayVideos:
      typeof stored.detectOverlayVideos === 'boolean'
        ? stored.detectOverlayVideos
        : DEFAULT_SETTINGS.detectOverlayVideos,
  };
}

export async function getSettings(): Promise<ExtensionSettings> {
  const result = await chrome.storage.sync.get(SETTINGS_STORAGE_KEY);
  return mergeSettings(result[SETTINGS_STORAGE_KEY] as Partial<ExtensionSettings> | undefined);
}

export async function saveSettings(
  patch: Partial<ExtensionSettings>
): Promise<ExtensionSettings> {
  const current = await getSettings();
  const next = mergeSettings({
    enabledActions: {
      ...current.enabledActions,
      ...(patch.enabledActions ?? {}),
    },
    gifDefaults: {
      ...current.gifDefaults,
      ...(patch.gifDefaults ?? {}),
    },
    detectOverlayVideos:
      patch.detectOverlayVideos ?? current.detectOverlayVideos,
  });
  await chrome.storage.sync.set({ [SETTINGS_STORAGE_KEY]: next });
  return next;
}

export async function resetSettings(): Promise<ExtensionSettings> {
  const fresh = structuredClone(DEFAULT_SETTINGS);
  await chrome.storage.sync.set({ [SETTINGS_STORAGE_KEY]: fresh });
  return fresh;
}

export function onSettingsChanged(
  callback: (settings: ExtensionSettings) => void
): () => void {
  const listener = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string
  ) => {
    if (areaName === 'sync' && changes[SETTINGS_STORAGE_KEY]) {
      const next = mergeSettings(
        changes[SETTINGS_STORAGE_KEY].newValue as Partial<ExtensionSettings> | undefined
      );
      callback(next);
    }
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

export async function getRecentJobs(): Promise<RecentJobRecord[]> {
  const result = await chrome.storage.local.get(HISTORY_STORAGE_KEY);
  const list = result[HISTORY_STORAGE_KEY];
  return Array.isArray(list) ? (list as RecentJobRecord[]) : [];
}

export async function addRecentJob(record: RecentJobRecord): Promise<void> {
  const existing = await getRecentJobs();
  const updated = [record, ...existing.filter((r) => r.id !== record.id)].slice(
    0,
    MAX_HISTORY_ITEMS
  );
  await chrome.storage.local.set({ [HISTORY_STORAGE_KEY]: updated });
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

/**
 * Strips path separators, traversal sequences, control chars, and Windows reserved names.
 */
export function sanitizeFilename(raw: string, fallback = 'video'): string {
  let cleaned = String(raw || '')
    .replace(/[<>:"/\\|?*\u0000-\u001F\u007F]/g, '_')
    .replace(/\.\.+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_.-]+|[_.-]+$/g, '')
    .slice(0, 80);

  if (!cleaned || WINDOWS_RESERVED_NAMES.test(cleaned)) {
    cleaned = fallback;
  }
  return cleaned;
}

/**
 * Produces a strictly flat, safe `.gif` filename suitable for `chrome.downloads.download`.
 */
export function sanitizeGifFilename(raw: string, fallback = 'clip'): string {
  const withoutExt = String(raw || '').replace(/\.gif$/i, '');
  const base = sanitizeFilename(withoutExt, fallback);
  return `${base}.gif`;
}

export function deriveGifFilename(srcUrl?: string, pageUrl?: string): string {
  const candidates = [srcUrl, pageUrl].filter(Boolean) as string[];
  for (const candidate of candidates) {
    try {
      const url = new URL(candidate);
      if (url.protocol === 'blob:') continue;
      const segments = url.pathname.split('/').filter(Boolean);
      const last = segments[segments.length - 1];
      if (last) {
        const stem = decodeURIComponent(last).replace(/\.[a-z0-9]{1,6}$/i, '');
        const clean = sanitizeFilename(stem, '');
        if (clean && clean.length >= 2 && !/^(index|watch|embed|video|media)$/i.test(clean)) {
          return `${clean}.gif`;
        }
      }
      const host = url.hostname.replace(/^www\./, '').split('.')[0];
      if (host) {
        return `${sanitizeFilename(host, 'clip')}_${Date.now().toString(36)}.gif`;
      }
    } catch {
      // Ignore malformed URLs
    }
  }
  return `clip_${Date.now().toString(36)}.gif`;
}
