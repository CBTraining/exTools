// src/shared/storage.ts
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

// src/popup/index.ts
var actionsListEl = document.getElementById("actionsList");
var recentListEl = document.getElementById("recentList");
var saveStatusEl = document.getElementById("saveStatus");
var resetBtn = document.getElementById("resetBtn");
var sizeCapMbEl = document.getElementById("sizeCapMb");
var defaultFpsEl = document.getElementById("defaultFps");
var defaultMaxWidthEl = document.getElementById("defaultMaxWidth");
var defaultMaxColorsEl = document.getElementById("defaultMaxColors");
var defaultMaxDurationEl = document.getElementById("defaultMaxDuration");
var defaultDitherEl = document.getElementById("defaultDither");
var detectOverlayVideosEl = document.getElementById("detectOverlayVideos");
var currentSettings = null;
var statusTimer = null;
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
  sizeCapMbEl.value = String(settings.gifDefaults.sizeCapMb);
  defaultFpsEl.value = String(settings.gifDefaults.fps);
  defaultMaxWidthEl.value = String(settings.gifDefaults.maxWidth);
  defaultMaxColorsEl.value = String(settings.gifDefaults.maxColors);
  defaultMaxDurationEl.value = String(settings.gifDefaults.maxDurationSec);
  defaultDitherEl.checked = settings.gifDefaults.dither;
  detectOverlayVideosEl.checked = settings.detectOverlayVideos;
}
function renderRecentJobs(jobs) {
  recentListEl.textContent = "";
  if (jobs.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-note";
    empty.textContent = "Right-click any video on a webpage to convert it to a GIF.";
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
    const capText = job.cappedToMb ? ` \xB7 <${job.cappedToMb}MB` : "";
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
var resetting = false;
function bindEvents() {
  const syncGifDefaults = () => {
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
      detectOverlayVideos: detectOverlayVideosEl.checked
    });
  };
  sizeCapMbEl.addEventListener("change", syncGifDefaults);
  defaultFpsEl.addEventListener("change", syncGifDefaults);
  defaultMaxWidthEl.addEventListener("change", syncGifDefaults);
  defaultMaxColorsEl.addEventListener("change", syncGifDefaults);
  defaultMaxDurationEl.addEventListener("change", syncGifDefaults);
  defaultDitherEl.addEventListener("change", syncGifDefaults);
  detectOverlayVideosEl.addEventListener("change", syncGifDefaults);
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
