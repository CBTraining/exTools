import type { BackgroundMessage, PopupStateResponse } from '../shared/messages.js';
import { formatBytes } from '../shared/storage.js';
import type { ActionDescriptor, ExtensionSettings, RecentJobRecord } from '../shared/types.js';

const actionsListEl = document.getElementById('actionsList') as HTMLDivElement;
const recentListEl = document.getElementById('recentList') as HTMLDivElement;
const saveStatusEl = document.getElementById('saveStatus') as HTMLSpanElement;
const resetBtn = document.getElementById('resetBtn') as HTMLButtonElement;

const imageShelfEnabledEl = document.getElementById('imageShelfEnabled') as HTMLInputElement;
const autoDetectNativeCopyEl = document.getElementById('autoDetectNativeCopy') as HTMLInputElement;
const sizeCapMbEl = document.getElementById('sizeCapMb') as HTMLInputElement;
const defaultFpsEl = document.getElementById('defaultFps') as HTMLSelectElement;
const defaultMaxWidthEl = document.getElementById('defaultMaxWidth') as HTMLSelectElement;
const defaultMaxColorsEl = document.getElementById('defaultMaxColors') as HTMLSelectElement;
const defaultMaxDurationEl = document.getElementById('defaultMaxDuration') as HTMLSelectElement;
const defaultDitherEl = document.getElementById('defaultDither') as HTMLInputElement;
const detectOverlayVideosEl = document.getElementById('detectOverlayVideos') as HTMLInputElement;
const enableVideoDropZoneEl = document.getElementById('enableVideoDropZone') as HTMLInputElement;

let currentSettings: ExtensionSettings | null = null;
let statusTimer: number | null = null;
let resetting = false;

function flashStatus(text: string): void {
  saveStatusEl.textContent = text;
  if (statusTimer !== null) window.clearTimeout(statusTimer);
  statusTimer = window.setTimeout(() => {
    saveStatusEl.textContent = 'Ready';
  }, 1800);
}

async function sendBg<T>(msg: BackgroundMessage): Promise<T> {
  return (await chrome.runtime.sendMessage(msg)) as T;
}

function renderActions(actions: ActionDescriptor[], settings: ExtensionSettings): void {
  actionsListEl.textContent = '';

  if (actions.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-note';
    empty.textContent = 'No actions registered.';
    actionsListEl.appendChild(empty);
    return;
  }

  for (const action of actions) {
    const row = document.createElement('label');
    row.className = 'action-item';

    const info = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'action-title';
    title.textContent = action.title;

    const desc = document.createElement('div');
    desc.className = 'action-desc';
    desc.textContent = action.description;

    info.appendChild(title);
    info.appendChild(desc);

    const toggle = document.createElement('input');
    toggle.type = 'checkbox';
    toggle.checked = settings.enabledActions[action.id] ?? action.defaultEnabled;
    toggle.addEventListener('change', () => {
      void updateSettings({
        enabledActions: {
          ...(currentSettings?.enabledActions ?? {}),
          [action.id]: toggle.checked,
        },
      });
    });

    row.appendChild(info);
    row.appendChild(toggle);
    actionsListEl.appendChild(row);
  }
}

function renderSettingsControls(settings: ExtensionSettings): void {
  imageShelfEnabledEl.checked = settings.imageShelf.enabled;
  autoDetectNativeCopyEl.checked = settings.imageShelf.autoDetectNativeCopy;
  sizeCapMbEl.value = String(settings.gifDefaults.sizeCapMb);
  defaultFpsEl.value = String(settings.gifDefaults.fps);
  defaultMaxWidthEl.value = String(settings.gifDefaults.maxWidth);
  defaultMaxColorsEl.value = String(settings.gifDefaults.maxColors);
  defaultMaxDurationEl.value = String(settings.gifDefaults.maxDurationSec);
  defaultDitherEl.checked = settings.gifDefaults.dither;
  detectOverlayVideosEl.checked = settings.detectOverlayVideos;
  enableVideoDropZoneEl.checked = settings.enableVideoDropZone;
}

function renderRecentJobs(jobs: RecentJobRecord[]): void {
  recentListEl.textContent = '';
  if (jobs.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-note';
    empty.textContent = 'Right-click any video on a webpage to convert it to a gif.';
    recentListEl.appendChild(empty);
    return;
  }

  for (const job of jobs) {
    const row = document.createElement('div');
    row.className = 'recent-item';

    const left = document.createElement('div');
    left.style.minWidth = '0';

    const name = document.createElement('div');
    name.className = 'recent-name';
    name.textContent = job.filename;
    name.title = job.filename;

    const meta = document.createElement('div');
    meta.className = 'recent-meta';
    const capText = job.cappedToMb ? ` · <${job.cappedToMb}mb` : '';
    meta.textContent = `${job.width}×${job.height} · ${job.fps} fps · ${job.frames}f${capText}`;

    left.appendChild(name);
    left.appendChild(meta);

    const size = document.createElement('div');
    size.className = 'recent-size';
    size.textContent = formatBytes(job.bytes);

    row.appendChild(left);
    row.appendChild(size);
    recentListEl.appendChild(row);
  }
}

async function updateSettings(patch: Partial<ExtensionSettings>): Promise<void> {
  const res = await sendBg<{
    settings: ExtensionSettings;
    actions: ActionDescriptor[];
  }>({
    type: 'UPDATE_SETTINGS',
    patch,
  });
  currentSettings = res.settings;
  renderActions(res.actions, res.settings);
  renderSettingsControls(res.settings);
  flashStatus('Saved');
}

function bindEvents(): void {
  const syncAllSettings = () => {
    if (!currentSettings || resetting) return;
    const cap = Math.max(1, Math.min(500, Math.round(Number(sizeCapMbEl.value) || 50)));
    void updateSettings({
      gifDefaults: {
        ...currentSettings.gifDefaults,
        sizeCapMb: cap,
        fps: Number(defaultFpsEl.value) || 15,
        maxWidth: Number(defaultMaxWidthEl.value),
        maxColors: Number(defaultMaxColorsEl.value) || 256,
        maxDurationSec: Number(defaultMaxDurationEl.value),
        dither: defaultDitherEl.checked,
      },
      imageShelf: {
        enabled: imageShelfEnabledEl.checked,
        autoDetectNativeCopy: autoDetectNativeCopyEl.checked,
      },
      detectOverlayVideos: detectOverlayVideosEl.checked,
      enableVideoDropZone: enableVideoDropZoneEl.checked,
    });
  };

  imageShelfEnabledEl.addEventListener('change', syncAllSettings);
  autoDetectNativeCopyEl.addEventListener('change', syncAllSettings);
  sizeCapMbEl.addEventListener('change', syncAllSettings);
  defaultFpsEl.addEventListener('change', syncAllSettings);
  defaultMaxWidthEl.addEventListener('change', syncAllSettings);
  defaultMaxColorsEl.addEventListener('change', syncAllSettings);
  defaultMaxDurationEl.addEventListener('change', syncAllSettings);
  defaultDitherEl.addEventListener('change', syncAllSettings);
  detectOverlayVideosEl.addEventListener('change', syncAllSettings);
  enableVideoDropZoneEl.addEventListener('change', syncAllSettings);

  resetBtn.addEventListener('mousedown', () => {
    resetting = true;
  });

  resetBtn.addEventListener('click', () => {
    resetting = true;
    void (async () => {
      try {
        const res = await sendBg<{
          settings: ExtensionSettings;
          actions: ActionDescriptor[];
        }>({ type: 'RESET_SETTINGS' });
        currentSettings = res.settings;
        renderActions(res.actions, res.settings);
        renderSettingsControls(res.settings);
        flashStatus('Reset to defaults');
      } finally {
        resetting = false;
      }
    })();
  });
}

async function init(): Promise<void> {
  bindEvents();
  const state = await sendBg<PopupStateResponse>({ type: 'GET_POPUP_STATE' });
  currentSettings = state.settings;
  renderActions(state.actions, state.settings);
  renderSettingsControls(state.settings);
  renderRecentJobs(state.recentJobs);
}

void init();
