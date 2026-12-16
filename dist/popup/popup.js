// src/shared/storage.ts
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 b";
  if (bytes < 1024) return `${Math.round(bytes)} b`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} kb`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} mb`;
}

// src/popup/index.ts
var actionsListEl = document.getElementById("actionsList");
var recentListEl = document.getElementById("recentList");
var saveStatusEl = document.getElementById("saveStatus");
var resetBtn = document.getElementById("resetBtn");
var imageShelfEnabledEl = document.getElementById("imageShelfEnabled");
var autoDetectNativeCopyEl = document.getElementById("autoDetectNativeCopy");
var sizeCapMbEl = document.getElementById("sizeCapMb");
var defaultFpsEl = document.getElementById("defaultFps");
var defaultMaxWidthEl = document.getElementById("defaultMaxWidth");
var defaultMaxColorsEl = document.getElementById("defaultMaxColors");
var defaultMaxDurationEl = document.getElementById("defaultMaxDuration");
var defaultDitherEl = document.getElementById("defaultDither");
var detectOverlayVideosEl = document.getElementById("detectOverlayVideos");
var enableVideoDropZoneEl = document.getElementById("enableVideoDropZone");
var currentSettings = null;
var statusTimer = null;
var resetting = false;
function flashStatus(text) {
  saveStatusEl.textContent = text;
  if (statusTimer !== null) window.clearTimeout(statusTimer);
  statusTimer = window.setTimeout(() => {
    saveStatusEl.textContent = "Ready";
  }, 1800);
}
async function sendBg(msg) {
  return await chrome.runtime.sendMessage(msg);
}
function renderActions(actions, settings) {
  actionsListEl.textContent = "";
  if (actions.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-note";
    empty.textContent = "No actions registered.";
    actionsListEl.appendChild(empty);
    return;
  }
  for (const action of actions) {
    const row = document.createElement("label");
    row.className = "action-item";
    const info = document.createElement("div");
    const title = document.createElement("div");
    title.className = "action-title";
    title.textContent = action.title;
    const desc = document.createElement("div");
    desc.className = "action-desc";
    desc.textContent = action.description;
    info.appendChild(title);
    info.appendChild(desc);
    const toggle = document.createElement("input");
    toggle.type = "checkbox";
    toggle.checked = settings.enabledActions[action.id] ?? action.defaultEnabled;
    toggle.addEventListener("change", () => {
      void updateSettings({
        enabledActions: {
          ...currentSettings?.enabledActions ?? {},
          [action.id]: toggle.checked
        }
      });
    });
    row.appendChild(info);
    row.appendChild(toggle);
    actionsListEl.appendChild(row);
  }
}
function renderSettingsControls(settings) {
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
function renderRecentJobs(jobs) {
  recentListEl.textContent = "";
  if (jobs.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-note";
    empty.textContent = "Right-click any video on a webpage to convert it to a gif.";
    recentListEl.appendChild(empty);
    return;
  }
  for (const job of jobs) {
    const row = document.createElement("div");
    row.className = "recent-item";
    const left = document.createElement("div");
    left.style.minWidth = "0";
    const name = document.createElement("div");
    name.className = "recent-name";
    name.textContent = job.filename;
    name.title = job.filename;
    const meta = document.createElement("div");
    meta.className = "recent-meta";
    const capText = job.cappedToMb ? ` \xB7 <${job.cappedToMb}mb` : "";
    meta.textContent = `${job.width}\xD7${job.height} \xB7 ${job.fps} fps \xB7 ${job.frames}f${capText}`;
    left.appendChild(name);
    left.appendChild(meta);
    const size = document.createElement("div");
    size.className = "recent-size";
    size.textContent = formatBytes(job.bytes);
    row.appendChild(left);
    row.appendChild(size);
    recentListEl.appendChild(row);
  }
}
async function updateSettings(patch) {
  const res = await sendBg({
    type: "UPDATE_SETTINGS",
    patch
  });
  currentSettings = res.settings;
  renderActions(res.actions, res.settings);
  renderSettingsControls(res.settings);
  flashStatus("Saved");
}
function bindEvents() {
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
        dither: defaultDitherEl.checked
      },
      imageShelf: {
        enabled: imageShelfEnabledEl.checked,
        autoDetectNativeCopy: autoDetectNativeCopyEl.checked
      },
      detectOverlayVideos: detectOverlayVideosEl.checked,
      enableVideoDropZone: enableVideoDropZoneEl.checked
    });
  };
  imageShelfEnabledEl.addEventListener("change", syncAllSettings);
  autoDetectNativeCopyEl.addEventListener("change", syncAllSettings);
  sizeCapMbEl.addEventListener("change", syncAllSettings);
  defaultFpsEl.addEventListener("change", syncAllSettings);
  defaultMaxWidthEl.addEventListener("change", syncAllSettings);
  defaultMaxColorsEl.addEventListener("change", syncAllSettings);
  defaultMaxDurationEl.addEventListener("change", syncAllSettings);
  defaultDitherEl.addEventListener("change", syncAllSettings);
  detectOverlayVideosEl.addEventListener("change", syncAllSettings);
  enableVideoDropZoneEl.addEventListener("change", syncAllSettings);
  resetBtn.addEventListener("mousedown", () => {
    resetting = true;
  });
  resetBtn.addEventListener("click", () => {
    resetting = true;
    void (async () => {
      try {
        const res = await sendBg({ type: "RESET_SETTINGS" });
        currentSettings = res.settings;
        renderActions(res.actions, res.settings);
        renderSettingsControls(res.settings);
        flashStatus("Reset to defaults");
      } finally {
        resetting = false;
      }
    })();
  });
}
async function init() {
  bindEvents();
  const state = await sendBg({ type: "GET_POPUP_STATE" });
  currentSettings = state.settings;
  renderActions(state.actions, state.settings);
  renderSettingsControls(state.settings);
  renderRecentJobs(state.recentJobs);
}
void init();
