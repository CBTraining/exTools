"use strict";
(() => {
  // src/shared/security.ts
  var MAX_FETCH_VIDEO_BYTES = 300 * 1024 * 1024;
  var MAX_FETCH_IMAGE_BYTES = 50 * 1024 * 1024;
  var MAX_INPAGE_BASE64_CHARS = 70 * 1024 * 1024;
  var MODAL_TOKEN_TTL_MS = 10 * 60 * 1e3;
  var SHELF_TOKEN_TTL_MS = 60 * 1e3;
  function isBackgroundSender(sender, runtimeId, extensionOriginPrefix) {
    if (sender.id !== runtimeId || sender.tab !== void 0) return false;
    return sender.url === void 0 || sender.url.startsWith(extensionOriginPrefix);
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
  function isAllowedVideoContentType(contentTypeHeader) {
    if (!contentTypeHeader) return true;
    const mime = contentTypeHeader.split(";")[0].trim().toLowerCase();
    if (!mime) return true;
    if (mime.startsWith("video/")) return true;
    if (mime === "application/octet-stream" || mime === "binary/octet-stream" || mime === "application/mp4" || mime === "application/ogg") {
      return true;
    }
    return false;
  }

  // src/shared/storage.ts
  var WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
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

  // src/offscreen/size-planner.ts
  var MIN_WIDTH = 96;
  var MIN_HEIGHT = 54;
  function estimatedBytesPerPixel(maxColors) {
    if (maxColors <= 32) return 0.2;
    if (maxColors <= 64) return 0.28;
    if (maxColors <= 128) return 0.36;
    return 0.45;
  }
  function estimateGifBytes(width, height, durationSec, fps, maxColors) {
    const frames = Math.max(1, Math.round(Math.max(0.1, durationSec) * fps));
    return Math.round(width * height * frames * estimatedBytesPerPixel(maxColors));
  }
  function makeEven(n) {
    const rounded = Math.round(n);
    return rounded % 2 === 0 ? rounded : Math.max(2, rounded - 1);
  }
  function scaleDimensions(srcWidth, srcHeight, targetWidth) {
    const safeSrcW = Math.max(2, srcWidth);
    const safeSrcH = Math.max(2, srcHeight);
    const aspect = safeSrcH / safeSrcW;
    const clampedW = Math.max(MIN_WIDTH, Math.min(safeSrcW, targetWidth));
    const width = makeEven(clampedW);
    const height = Math.max(MIN_HEIGHT, makeEven(width * aspect));
    return { width, height };
  }

  // src/content/custom-modal.ts
  var MODAL_HOST_ID = "contextcraft-custom-modal-host";
  var MODAL_STYLES = `
  :host {
    all: initial;
    position: fixed;
    inset: 0;
    z-index: 2147483647;
    font-family: "Inter", "SF Pro Text", "Segoe UI", system-ui, -apple-system, sans-serif;
    -webkit-font-smoothing: antialiased;
  }

  * {
    box-sizing: border-box;
    font-family: inherit;
    box-shadow: none !important;
  }

  .backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.58);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    animation: cc-fade-in 0.16s ease-out;
  }

  @keyframes cc-fade-in {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  .modal {
    width: 100%;
    max-width: 448px;
    max-height: 92vh;
    overflow-y: auto;
    background: rgba(8, 10, 12, 0.86);
    backdrop-filter: blur(20px);
    -webkit-backdrop-filter: blur(20px);
    color: #ffffff;
    border: 1px solid rgba(255, 255, 255, 0.13);
    border-radius: 16px;
    padding: 18px 20px 20px;
    animation: cc-modal-in 0.22s cubic-bezier(0.16, 1, 0.3, 1);
  }

  @keyframes cc-modal-in {
    from {
      opacity: 0;
      transform: translateY(8px) scale(0.98);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  .gradient-text {
    background: linear-gradient(135deg, #a3e635 0%, #2dd4bf 100%);
    -webkit-background-clip: text;
    background-clip: text;
    -webkit-text-fill-color: transparent;
  }

  .top-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 14px;
  }

  .title-group {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .logo-badge {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(163, 230, 53, 0.3);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .logo-badge svg {
    width: 15px;
    height: 15px;
    display: block;
  }

  h2 {
    margin: 0;
    font-size: 15px;
    font-weight: 650;
    letter-spacing: -0.015em;
  }

  .subtitle {
    font-size: 11.5px;
    color: rgba(255, 255, 255, 0.58);
    margin-top: 1px;
  }

  .close-btn {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: rgba(255, 255, 255, 0.04);
    color: rgba(255, 255, 255, 0.72);
    font-size: 16px;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
  }

  .close-btn:hover {
    background: rgba(255, 255, 255, 0.1);
    border-color: rgba(163, 230, 53, 0.45);
    color: #ffffff;
  }

  .preview-card {
    display: flex;
    gap: 12px;
    align-items: center;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 11px;
    padding: 9px 10px;
    margin-bottom: 14px;
  }

  .thumb {
    width: 84px;
    height: 50px;
    border-radius: 7px;
    object-fit: cover;
    background: rgba(255, 255, 255, 0.05);
    flex-shrink: 0;
  }

  .thumb-placeholder {
    width: 84px;
    height: 50px;
    border-radius: 7px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.08);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 11.5px;
    font-weight: 550;
    flex-shrink: 0;
  }

  .meta-info {
    flex: 1;
    min-width: 0;
  }

  .meta-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 5px;
  }

  .pill {
    font-size: 11px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    padding: 2px 7px;
    border-radius: 999px;
    background: rgba(45, 212, 191, 0.1);
    border: 1px solid rgba(45, 212, 191, 0.25);
    color: #2dd4bf;
  }

  .section {
    margin-bottom: 13px;
  }

  .section-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 6px;
  }

  label {
    font-size: 12px;
    font-weight: 550;
    color: rgba(255, 255, 255, 0.85);
  }

  .hint {
    font-size: 11px;
    color: rgba(255, 255, 255, 0.56);
  }

  .trim-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }

  .input-box {
    width: 100%;
    background: rgba(0, 0, 0, 0.55);
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 8px;
    padding: 7px 10px;
    color: #ffffff;
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
    outline: none;
    transition: border-color 0.15s ease;
  }

  .input-box:focus {
    border-color: #2dd4bf;
  }

  .chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .chip {
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(255, 255, 255, 0.04);
    color: rgba(255, 255, 255, 0.82);
    border-radius: 8px;
    padding: 5px 10px;
    font-size: 12px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: border-color 0.14s ease, background 0.14s ease, color 0.14s ease, transform 0.1s ease;
  }

  .chip:hover {
    background: rgba(255, 255, 255, 0.09);
    border-color: rgba(255, 255, 255, 0.28);
    color: #ffffff;
  }

  .chip:active {
    transform: scale(0.97);
  }

  .chip.active {
    background: linear-gradient(135deg, #a3e635 0%, #2dd4bf 100%);
    border-color: transparent;
    color: #080a0c;
    font-weight: 650;
  }

  .toggle-label {
    display: flex;
    align-items: center;
    gap: 8px;
    cursor: pointer;
    font-size: 12px;
    color: rgba(255, 255, 255, 0.8);
  }

  .toggle-label input[type="checkbox"] {
    appearance: none;
    -webkit-appearance: none;
    width: 28px;
    height: 16px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.14);
    border: 1px solid rgba(255, 255, 255, 0.18);
    position: relative;
    cursor: pointer;
    flex-shrink: 0;
    transition: background 0.18s ease, border-color 0.18s ease;
  }

  .toggle-label input[type="checkbox"]::after {
    content: "";
    position: absolute;
    top: 2px;
    left: 2px;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: #ffffff;
    transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), background 0.18s ease;
  }

  .toggle-label input[type="checkbox"]:checked {
    background: linear-gradient(135deg, #a3e635 0%, #2dd4bf 100%);
    border-color: transparent;
  }

  .toggle-label input[type="checkbox"]:checked::after {
    transform: translateX(12px);
    background: #080a0c;
  }

  .estimate-bar {
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 10px;
    padding: 9px 12px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin: 14px 0 15px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  .estimate-value {
    font-weight: 650;
    background: linear-gradient(135deg, #a3e635 0%, #2dd4bf 100%);
    -webkit-background-clip: text;
    background-clip: text;
    -webkit-text-fill-color: transparent;
  }

  .estimate-value.capped {
    background: linear-gradient(90deg, #a3e635 0%, #2dd4bf 50%, #a855f7 100%);
    -webkit-background-clip: text;
    background-clip: text;
    -webkit-text-fill-color: transparent;
  }

  .footer {
    display: flex;
    gap: 10px;
    justify-content: flex-end;
  }

  .btn-secondary {
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(255, 255, 255, 0.04);
    color: rgba(255, 255, 255, 0.88);
    padding: 8px 14px;
    border-radius: 9px;
    font-size: 12.5px;
    font-weight: 550;
    cursor: pointer;
    transition: background 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
  }

  .btn-secondary:hover {
    background: rgba(255, 255, 255, 0.1);
    border-color: rgba(255, 255, 255, 0.28);
  }

  .btn-secondary:active {
    transform: scale(0.97);
  }

  .btn-primary {
    border: none;
    background: linear-gradient(135deg, #a3e635 0%, #2dd4bf 100%);
    color: #080a0c;
    padding: 8px 16px;
    border-radius: 9px;
    font-size: 12.5px;
    font-weight: 650;
    cursor: pointer;
    transition: filter 0.15s ease, transform 0.1s ease;
  }

  .btn-primary:hover {
    filter: brightness(1.06);
  }

  .btn-primary:active {
    transform: scale(0.97);
  }

  .quick-link {
    background: none;
    border: none;
    font-size: 11.5px;
    font-weight: 550;
    cursor: pointer;
    padding: 0;
    color: #2dd4bf;
  }

  .quick-link:hover {
    text-decoration: underline;
  }

  .custom-mb-wrap {
    margin-top: 8px;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  @media (prefers-reduced-motion: reduce) {
    * {
      animation: none !important;
      transition: none !important;
    }
  }
`;
  var SVG_NS = "http://www.w3.org/2000/svg";
  function createPlayIconSvg() {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 20 20");
    svg.setAttribute("fill", "none");
    const defs = document.createElementNS(SVG_NS, "defs");
    const grad = document.createElementNS(SVG_NS, "linearGradient");
    grad.setAttribute("id", "cc-modal-grad");
    grad.setAttribute("x1", "0%");
    grad.setAttribute("y1", "0%");
    grad.setAttribute("x2", "100%");
    grad.setAttribute("y2", "100%");
    const s1 = document.createElementNS(SVG_NS, "stop");
    s1.setAttribute("offset", "0%");
    s1.setAttribute("stop-color", "#a3e635");
    const s2 = document.createElementNS(SVG_NS, "stop");
    s2.setAttribute("offset", "100%");
    s2.setAttribute("stop-color", "#2dd4bf");
    grad.appendChild(s1);
    grad.appendChild(s2);
    defs.appendChild(grad);
    svg.appendChild(defs);
    const play = document.createElementNS(SVG_NS, "path");
    play.setAttribute("d", "M6.5 4.8L15.2 10L6.5 15.2V4.8Z");
    play.setAttribute("fill", "url(#cc-modal-grad)");
    svg.appendChild(play);
    return svg;
  }
  var CustomGifModal = class {
    host = null;
    onKeyDownBound = null;
    open(metadata, settings, onSubmit) {
      this.close();
      const host = document.createElement("div");
      host.id = MODAL_HOST_ID;
      const shadow = host.attachShadow({ mode: "closed" });
      const style = document.createElement("style");
      style.textContent = MODAL_STYLES;
      shadow.appendChild(style);
      const duration = metadata.duration > 0 ? metadata.duration : 15;
      const defaultEnd = settings.gifDefaults.maxDurationSec > 0 ? Math.min(duration, settings.gifDefaults.maxDurationSec) : duration;
      const state = {
        startSec: 0,
        endSec: Number(defaultEnd.toFixed(1)),
        fps: settings.gifDefaults.fps,
        maxWidth: settings.gifDefaults.maxWidth,
        maxColors: settings.gifDefaults.maxColors,
        dither: settings.gifDefaults.dither,
        sizeCapMode: "50",
        customMb: settings.gifDefaults.sizeCapMb || 50,
        filename: metadata.suggestedFilename || "clip.gif"
      };
      const backdrop = document.createElement("div");
      backdrop.className = "backdrop";
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) this.close();
      });
      const modal = document.createElement("div");
      modal.className = "modal";
      modal.setAttribute("role", "dialog");
      modal.setAttribute("aria-label", "Save as gif (custom)");
      const topBar = document.createElement("div");
      topBar.className = "top-bar";
      const titleGroup = document.createElement("div");
      titleGroup.className = "title-group";
      const logoBadge = document.createElement("div");
      logoBadge.className = "logo-badge";
      logoBadge.appendChild(createPlayIconSvg());
      const headingWrap = document.createElement("div");
      const h2 = document.createElement("h2");
      h2.className = "gradient-text";
      h2.textContent = "Save as gif (custom)";
      const subtitle = document.createElement("div");
      subtitle.className = "subtitle";
      subtitle.textContent = "Trim, tune quality, or enforce a strict file-size cap";
      headingWrap.appendChild(h2);
      headingWrap.appendChild(subtitle);
      titleGroup.appendChild(logoBadge);
      titleGroup.appendChild(headingWrap);
      topBar.appendChild(titleGroup);
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "close-btn";
      closeBtn.textContent = "\xD7";
      closeBtn.addEventListener("click", () => this.close());
      topBar.appendChild(closeBtn);
      modal.appendChild(topBar);
      const previewCard = document.createElement("div");
      previewCard.className = "preview-card";
      if (metadata.previewDataUrl) {
        const img = document.createElement("img");
        img.className = "thumb";
        img.src = metadata.previewDataUrl;
        img.alt = "Video preview";
        previewCard.appendChild(img);
      } else {
        const ph = document.createElement("div");
        ph.className = "thumb-placeholder gradient-text";
        ph.textContent = "video";
        previewCard.appendChild(ph);
      }
      const metaInfo = document.createElement("div");
      metaInfo.className = "meta-info";
      const metaTitle = document.createElement("div");
      metaTitle.style.fontSize = "12.5px";
      metaTitle.style.fontWeight = "550";
      metaTitle.style.whiteSpace = "nowrap";
      metaTitle.style.overflow = "hidden";
      metaTitle.style.textOverflow = "ellipsis";
      metaTitle.textContent = metadata.suggestedFilename;
      metaInfo.appendChild(metaTitle);
      const pills = document.createElement("div");
      pills.className = "meta-pills";
      const dimPill = document.createElement("span");
      dimPill.className = "pill";
      dimPill.textContent = `${metadata.width}\xD7${metadata.height}`;
      pills.appendChild(dimPill);
      const durPill = document.createElement("span");
      durPill.className = "pill";
      durPill.textContent = metadata.duration > 0 ? `${metadata.duration.toFixed(1)}s` : "Live stream";
      pills.appendChild(durPill);
      if (metadata.isBlob) {
        const blobPill = document.createElement("span");
        blobPill.className = "pill";
        blobPill.textContent = "Stream capture";
        pills.appendChild(blobPill);
      }
      metaInfo.appendChild(pills);
      previewCard.appendChild(metaInfo);
      modal.appendChild(previewCard);
      const estimateBar = document.createElement("div");
      estimateBar.className = "estimate-bar";
      const estimateLabel = document.createElement("span");
      estimateLabel.style.color = "rgba(255, 255, 255, 0.62)";
      const estimateVal = document.createElement("span");
      estimateVal.className = "estimate-value";
      estimateBar.appendChild(estimateLabel);
      estimateBar.appendChild(estimateVal);
      const getEffectiveCapBytes = () => {
        if (state.sizeCapMode === "none") return void 0;
        const mb = state.sizeCapMode === "custom" ? Math.max(0.5, state.customMb) : Number(state.sizeCapMode);
        return Math.round(mb * 1024 * 1024);
      };
      const refreshEstimate = () => {
        const clipDur = Math.max(0.1, state.endSec - state.startSec);
        const targetW = state.maxWidth > 0 ? state.maxWidth : Math.min(metadata.width, 1280);
        const dims = scaleDimensions(metadata.width, metadata.height, targetW);
        const rawEst = estimateGifBytes(
          dims.width,
          dims.height,
          clipDur,
          state.fps,
          state.maxColors
        );
        const capBytes = getEffectiveCapBytes();
        estimateLabel.textContent = `Clip ${clipDur.toFixed(1)}s \xB7 ${dims.width}\xD7${dims.height} \xB7 ${state.fps} fps`;
        if (capBytes && rawEst > capBytes) {
          estimateVal.className = "estimate-value capped";
          estimateVal.textContent = `Auto-fit < ${formatBytes(capBytes)}`;
        } else {
          estimateVal.className = "estimate-value";
          estimateVal.textContent = `~${formatBytes(rawEst)}`;
        }
      };
      const trimSection = document.createElement("div");
      trimSection.className = "section";
      const trimHead = document.createElement("div");
      trimHead.className = "section-head";
      const trimLabel = document.createElement("label");
      trimLabel.textContent = "Trim range (seconds)";
      trimHead.appendChild(trimLabel);
      const quickTrimWrap = document.createElement("div");
      quickTrimWrap.style.display = "flex";
      quickTrimWrap.style.gap = "10px";
      if (metadata.currentTime > 0.2) {
        const useCurBtn = document.createElement("button");
        useCurBtn.type = "button";
        useCurBtn.className = "quick-link";
        useCurBtn.textContent = `Start @ ${metadata.currentTime.toFixed(1)}s`;
        useCurBtn.addEventListener("click", () => {
          state.startSec = Number(metadata.currentTime.toFixed(1));
          if (state.endSec <= state.startSec + 0.5) {
            state.endSec = Number(Math.min(duration, state.startSec + 10).toFixed(1));
          }
          startInput.value = String(state.startSec);
          endInput.value = String(state.endSec);
          refreshEstimate();
        });
        quickTrimWrap.appendChild(useCurBtn);
      }
      const fullBtn = document.createElement("button");
      fullBtn.type = "button";
      fullBtn.className = "quick-link";
      fullBtn.textContent = "Full video";
      fullBtn.addEventListener("click", () => {
        state.startSec = 0;
        state.endSec = Number(duration.toFixed(1));
        startInput.value = "0";
        endInput.value = String(state.endSec);
        refreshEstimate();
      });
      quickTrimWrap.appendChild(fullBtn);
      trimHead.appendChild(quickTrimWrap);
      trimSection.appendChild(trimHead);
      const trimGrid = document.createElement("div");
      trimGrid.className = "trim-grid";
      const startInput = document.createElement("input");
      startInput.type = "number";
      startInput.className = "input-box";
      startInput.min = "0";
      startInput.max = String(Math.max(0.1, duration - 0.1));
      startInput.step = "0.1";
      startInput.value = String(state.startSec);
      startInput.placeholder = "Start (s)";
      startInput.addEventListener("input", () => {
        state.startSec = Math.max(0, Number(startInput.value) || 0);
        refreshEstimate();
      });
      const endInput = document.createElement("input");
      endInput.type = "number";
      endInput.className = "input-box";
      endInput.min = "0.2";
      endInput.max = String(Math.max(1, duration));
      endInput.step = "0.1";
      endInput.value = String(state.endSec);
      endInput.placeholder = "End (s)";
      endInput.addEventListener("input", () => {
        state.endSec = Math.max(state.startSec + 0.2, Number(endInput.value) || duration);
        refreshEstimate();
      });
      trimGrid.appendChild(startInput);
      trimGrid.appendChild(endInput);
      trimSection.appendChild(trimGrid);
      modal.appendChild(trimSection);
      function addChipGroup(title, items, initial, onSelect) {
        const sec = document.createElement("div");
        sec.className = "section";
        const head = document.createElement("div");
        head.className = "section-head";
        const lbl = document.createElement("label");
        lbl.textContent = title;
        head.appendChild(lbl);
        sec.appendChild(head);
        const row = document.createElement("div");
        row.className = "chip-row";
        const buttons = [];
        for (const item of items) {
          const chip = document.createElement("button");
          chip.type = "button";
          chip.className = `chip ${item.value === initial ? "active" : ""}`;
          chip.textContent = item.label;
          chip.addEventListener("click", () => {
            for (const b of buttons) b.classList.remove("active");
            chip.classList.add("active");
            onSelect(item.value);
            refreshEstimate();
          });
          buttons.push(chip);
          row.appendChild(chip);
        }
        sec.appendChild(row);
        modal.appendChild(sec);
        return sec;
      }
      addChipGroup(
        "Frame rate",
        [8, 10, 12, 15, 20, 24].map((v) => ({ label: `${v} fps`, value: v })),
        state.fps,
        (v) => {
          state.fps = v;
        }
      );
      addChipGroup(
        "Max width",
        [
          { label: "Original", value: 0 },
          { label: "720px", value: 720 },
          { label: "640px", value: 640 },
          { label: "480px", value: 480 },
          { label: "360px", value: 360 }
        ],
        state.maxWidth,
        (v) => {
          state.maxWidth = v;
        }
      );
      const palSec = addChipGroup(
        "Color palette",
        [
          { label: "High (256)", value: 256 },
          { label: "Balanced (128)", value: 128 },
          { label: "Compact (64)", value: 64 }
        ],
        state.maxColors,
        (v) => {
          state.maxColors = v;
        }
      );
      const ditherRow = document.createElement("div");
      ditherRow.style.marginTop = "8px";
      const ditherLbl = document.createElement("label");
      ditherLbl.className = "toggle-label";
      const ditherCheck = document.createElement("input");
      ditherCheck.type = "checkbox";
      ditherCheck.checked = state.dither;
      ditherCheck.addEventListener("change", () => {
        state.dither = ditherCheck.checked;
      });
      ditherLbl.appendChild(ditherCheck);
      ditherLbl.appendChild(document.createTextNode("Ordered dithering (smoother gradients)"));
      ditherRow.appendChild(ditherLbl);
      palSec.appendChild(ditherRow);
      const customMbWrap = document.createElement("div");
      customMbWrap.className = "custom-mb-wrap";
      customMbWrap.style.display = "none";
      const customMbInput = document.createElement("input");
      customMbInput.type = "number";
      customMbInput.className = "input-box";
      customMbInput.min = "0.5";
      customMbInput.max = "500";
      customMbInput.step = "0.5";
      customMbInput.value = String(state.customMb);
      customMbInput.style.width = "110px";
      customMbInput.addEventListener("input", () => {
        state.customMb = Math.max(0.5, Number(customMbInput.value) || 50);
        refreshEstimate();
      });
      const customMbUnit = document.createElement("span");
      customMbUnit.className = "hint";
      customMbUnit.textContent = "mb maximum file size";
      customMbWrap.appendChild(customMbInput);
      customMbWrap.appendChild(customMbUnit);
      const capSec = addChipGroup(
        "File size limit",
        [
          { label: "No limit", value: "none" },
          { label: "< 8 mb", value: "8" },
          { label: "< 10 mb", value: "10" },
          { label: "< 25 mb", value: "25" },
          { label: "< 50 mb", value: "50" },
          { label: "Custom", value: "custom" }
        ],
        state.sizeCapMode,
        (v) => {
          state.sizeCapMode = v;
          customMbWrap.style.display = v === "custom" ? "flex" : "none";
        }
      );
      capSec.appendChild(customMbWrap);
      const fileSec = document.createElement("div");
      fileSec.className = "section";
      const fileHead = document.createElement("div");
      fileHead.className = "section-head";
      const fileLbl = document.createElement("label");
      fileLbl.textContent = "Output filename";
      fileHead.appendChild(fileLbl);
      fileSec.appendChild(fileHead);
      const fileInput = document.createElement("input");
      fileInput.type = "text";
      fileInput.className = "input-box";
      fileInput.value = state.filename;
      fileInput.addEventListener("input", () => {
        state.filename = fileInput.value.trim() || "clip.gif";
      });
      fileSec.appendChild(fileInput);
      modal.appendChild(fileSec);
      modal.appendChild(estimateBar);
      refreshEstimate();
      const footer = document.createElement("div");
      footer.className = "footer";
      const cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.className = "btn-secondary";
      cancelBtn.textContent = "Cancel";
      cancelBtn.addEventListener("click", () => this.close());
      const convertBtn = document.createElement("button");
      convertBtn.type = "button";
      convertBtn.className = "btn-primary";
      convertBtn.textContent = "Convert & save gif";
      convertBtn.addEventListener("click", () => {
        const opts = {
          fps: state.fps,
          maxWidth: state.maxWidth,
          maxColors: state.maxColors,
          dither: state.dither,
          startTimeSec: Math.max(0, state.startSec),
          endTimeSec: Math.max(state.startSec + 0.2, state.endSec),
          maxBytes: getEffectiveCapBytes(),
          filename: state.filename.endsWith(".gif") ? state.filename : `${state.filename}.gif`
        };
        this.close();
        onSubmit(opts);
      });
      footer.appendChild(cancelBtn);
      footer.appendChild(convertBtn);
      modal.appendChild(footer);
      backdrop.appendChild(modal);
      shadow.appendChild(backdrop);
      (document.documentElement || document.body).appendChild(host);
      this.host = host;
      convertBtn.focus();
      this.onKeyDownBound = (e) => {
        if (e.key === "Escape") this.close();
      };
      window.addEventListener("keydown", this.onKeyDownBound, true);
    }
    close() {
      if (this.onKeyDownBound) {
        window.removeEventListener("keydown", this.onKeyDownBound, true);
        this.onKeyDownBound = null;
      }
      if (this.host) {
        this.host.remove();
        this.host = null;
      }
      const leftover = document.getElementById(MODAL_HOST_ID);
      if (leftover) leftover.remove();
    }
  };

  // src/content/image-dock.ts
  var DOCK_HOST_ID = "contextcraft-image-dock-host";
  var AUTO_HIDE_MS = 18e3;
  var DOCK_STYLES = `
  :host {
    all: initial;
    position: fixed;
    top: 18px;
    right: 18px;
    z-index: 2147483647;
    font-family: "Inter", "SF Pro Text", "Segoe UI", system-ui, -apple-system, sans-serif;
    -webkit-font-smoothing: antialiased;
    pointer-events: none;
  }

  * {
    box-sizing: border-box;
    font-family: inherit;
    box-shadow: none !important;
  }

  .card {
    pointer-events: auto;
    width: 224px;
    background: rgba(8, 10, 12, 0.82);
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
    color: #ffffff;
    border: 1px solid rgba(255, 255, 255, 0.13);
    border-radius: 13px;
    overflow: hidden;
    animation: cc-dock-in 0.26s cubic-bezier(0.16, 1, 0.3, 1);
    transition: opacity 0.2s ease, transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.18s ease;
  }

  .card:hover {
    border-color: rgba(163, 230, 53, 0.38);
  }

  .card.dragging {
    border-color: rgba(45, 212, 191, 0.72);
    transform: scale(0.97);
    opacity: 0.78;
  }

  .card.closing {
    opacity: 0;
    transform: translateY(-8px) scale(0.97);
  }

  @keyframes cc-dock-in {
    from {
      opacity: 0;
      transform: translateY(-10px) scale(0.96);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  .top-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 10px 6px;
    gap: 8px;
  }

  .title-wrap {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .title-wrap svg {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    display: block;
  }

  .title-text {
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: -0.01em;
    background: linear-gradient(135deg, #a3e635 0%, #2dd4bf 100%);
    -webkit-background-clip: text;
    background-clip: text;
    -webkit-text-fill-color: transparent;
    white-space: nowrap;
  }

  .close-btn {
    width: 22px;
    height: 22px;
    border-radius: 6px;
    border: 1px solid rgba(255, 255, 255, 0.1);
    background: rgba(255, 255, 255, 0.04);
    color: rgba(255, 255, 255, 0.7);
    font-size: 14px;
    line-height: 1;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
  }

  .close-btn:hover {
    background: rgba(255, 255, 255, 0.12);
    border-color: rgba(163, 230, 53, 0.4);
    color: #ffffff;
  }

  .thumb-stage {
    position: relative;
    margin: 0 10px;
    height: 124px;
    border-radius: 9px;
    border: 1px solid rgba(255, 255, 255, 0.09);
    background-color: rgba(255, 255, 255, 0.03);
    background-image:
      linear-gradient(45deg, rgba(255, 255, 255, 0.04) 25%, transparent 25%),
      linear-gradient(-45deg, rgba(255, 255, 255, 0.04) 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, rgba(255, 255, 255, 0.04) 75%),
      linear-gradient(-45deg, transparent 75%, rgba(255, 255, 255, 0.04) 75%);
    background-size: 14px 14px;
    background-position: 0 0, 0 7px, 7px -7px, -7px 0;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    cursor: grab;
  }

  .thumb-stage:active {
    cursor: grabbing;
  }

  .thumb-img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    display: block;
    user-select: none;
    -webkit-user-drag: element;
    transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .thumb-stage:hover .thumb-img {
    transform: scale(1.03);
  }

  .drag-hint {
    position: absolute;
    bottom: 6px;
    left: 50%;
    transform: translateX(-50%);
    padding: 2px 8px;
    border-radius: 999px;
    background: rgba(8, 10, 12, 0.84);
    border: 1px solid rgba(255, 255, 255, 0.14);
    font-size: 10.5px;
    font-weight: 500;
    color: rgba(255, 255, 255, 0.9);
    pointer-events: none;
    white-space: nowrap;
    transition: opacity 0.16s ease, transform 0.16s ease;
  }

  .card.dragging .drag-hint {
    opacity: 0;
  }

  .meta-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 10px 9px;
    gap: 8px;
  }

  .meta-text {
    min-width: 0;
    flex: 1;
  }

  .file-name {
    font-size: 11.5px;
    font-weight: 550;
    color: #ffffff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .file-stats {
    font-size: 10.5px;
    color: rgba(255, 255, 255, 0.58);
    font-variant-numeric: tabular-nums;
    margin-top: 1px;
  }

  .btn-group {
    display: flex;
    gap: 5px;
    flex-shrink: 0;
  }

  .mini-btn {
    border: 1px solid rgba(255, 255, 255, 0.13);
    background: rgba(255, 255, 255, 0.05);
    color: #ffffff;
    font-size: 11px;
    font-weight: 500;
    padding: 4px 8px;
    border-radius: 7px;
    cursor: pointer;
    transition: background 0.14s ease, border-color 0.14s ease, transform 0.1s ease;
  }

  .mini-btn:hover {
    background: rgba(255, 255, 255, 0.12);
    border-color: rgba(45, 212, 191, 0.5);
  }

  .mini-btn:active {
    transform: scale(0.95);
  }

  .timer-track {
    height: 3px;
    width: 100%;
    background: rgba(255, 255, 255, 0.08);
    overflow: hidden;
  }

  .timer-fill {
    height: 100%;
    width: 100%;
    transform-origin: left center;
    background: linear-gradient(90deg, #a3e635 0%, #2dd4bf 52%, #a855f7 100%);
    animation: cc-countdown ${AUTO_HIDE_MS}ms linear forwards;
  }

  .card:hover .timer-fill,
  .card.dragging .timer-fill {
    animation-play-state: paused;
  }

  @keyframes cc-countdown {
    from { transform: scaleX(1); }
    to { transform: scaleX(0); }
  }

  @media (prefers-reduced-motion: reduce) {
    .card,
    .thumb-img {
      animation: none !important;
      transition: none !important;
    }
  }
`;
  var SVG_NS2 = "http://www.w3.org/2000/svg";
  function createImageIconSvg() {
    const svg = document.createElementNS(SVG_NS2, "svg");
    svg.setAttribute("viewBox", "0 0 20 20");
    svg.setAttribute("fill", "none");
    const defs = document.createElementNS(SVG_NS2, "defs");
    const grad = document.createElementNS(SVG_NS2, "linearGradient");
    grad.setAttribute("id", "cc-dock-grad");
    grad.setAttribute("x1", "0%");
    grad.setAttribute("y1", "0%");
    grad.setAttribute("x2", "100%");
    grad.setAttribute("y2", "100%");
    const s1 = document.createElementNS(SVG_NS2, "stop");
    s1.setAttribute("offset", "0%");
    s1.setAttribute("stop-color", "#a3e635");
    const s2 = document.createElementNS(SVG_NS2, "stop");
    s2.setAttribute("offset", "100%");
    s2.setAttribute("stop-color", "#2dd4bf");
    grad.appendChild(s1);
    grad.appendChild(s2);
    defs.appendChild(grad);
    svg.appendChild(defs);
    const rect = document.createElementNS(SVG_NS2, "rect");
    rect.setAttribute("x", "2.5");
    rect.setAttribute("y", "3.5");
    rect.setAttribute("width", "15");
    rect.setAttribute("height", "13");
    rect.setAttribute("rx", "2.5");
    rect.setAttribute("stroke", "url(#cc-dock-grad)");
    rect.setAttribute("stroke-width", "1.7");
    svg.appendChild(rect);
    const dot = document.createElementNS(SVG_NS2, "circle");
    dot.setAttribute("cx", "7");
    dot.setAttribute("cy", "7.8");
    dot.setAttribute("r", "1.3");
    dot.setAttribute("fill", "url(#cc-dock-grad)");
    svg.appendChild(dot);
    const path = document.createElementNS(SVG_NS2, "path");
    path.setAttribute("d", "M4.5 14L8.2 10.4L10.8 12.8L13.2 10.6L16 14");
    path.setAttribute("stroke", "url(#cc-dock-grad)");
    path.setAttribute("stroke-width", "1.6");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.appendChild(path);
    return svg;
  }
  function base64ToPngBlob(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: "image/png" });
  }
  var ImageDockManager = class {
    constructor(onDownloadPng, onDismissShelf) {
      this.onDownloadPng = onDownloadPng;
      this.onDismissShelf = onDismissShelf;
      this.onPageHideBound = () => this.disposeCurrent();
    }
    host = null;
    activeBlobUrl = null;
    activeShelfToken = null;
    hideTimer = null;
    remainingMs = AUTO_HIDE_MS;
    timerStartedAt = 0;
    paused = false;
    onPageHideBound;
    show(payload, writeToClipboard) {
      this.disposeCurrent();
      const pngBlob = base64ToPngBlob(payload.pngBase64);
      const pngFile = new File([pngBlob], payload.filename, { type: "image/png" });
      const blobUrl = URL.createObjectURL(pngBlob);
      this.activeBlobUrl = blobUrl;
      this.activeShelfToken = payload.shelfToken;
      if (writeToClipboard) {
        void this.tryCopyBlobToClipboard(pngBlob);
      }
      const host = document.createElement("div");
      host.id = DOCK_HOST_ID;
      const shadow = host.attachShadow({ mode: "closed" });
      const style = document.createElement("style");
      style.textContent = DOCK_STYLES;
      shadow.appendChild(style);
      const card = document.createElement("div");
      card.className = "card";
      const topRow = document.createElement("div");
      topRow.className = "top-row";
      const titleWrap = document.createElement("div");
      titleWrap.className = "title-wrap";
      titleWrap.appendChild(createImageIconSvg());
      const titleText = document.createElement("span");
      titleText.className = "title-text";
      titleText.textContent = "Ready as png";
      titleWrap.appendChild(titleText);
      topRow.appendChild(titleWrap);
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "close-btn";
      closeBtn.textContent = "\xD7";
      closeBtn.title = "Dismiss";
      closeBtn.addEventListener("click", () => this.dismiss(card));
      topRow.appendChild(closeBtn);
      card.appendChild(topRow);
      const stage = document.createElement("div");
      stage.className = "thumb-stage";
      stage.draggable = true;
      const img = document.createElement("img");
      img.className = "thumb-img";
      img.src = blobUrl;
      img.alt = payload.filename;
      img.decoding = "async";
      img.draggable = true;
      stage.appendChild(img);
      const dragHint = document.createElement("div");
      dragHint.className = "drag-hint";
      dragHint.textContent = "Drag out as png";
      stage.appendChild(dragHint);
      const onDragStart = (event) => {
        card.classList.add("dragging");
        this.pauseCountdown();
        const dt = event.dataTransfer;
        if (!dt) return;
        dt.effectAllowed = "copy";
        try {
          dt.items.clear();
          dt.items.add(pngFile);
        } catch {
        }
        try {
          dt.setData("DownloadURL", `image/png:${payload.filename}:${blobUrl}`);
        } catch {
        }
        try {
          dt.setData("text/uri-list", blobUrl);
          dt.setData("text/plain", payload.filename);
        } catch {
        }
      };
      const onDragEnd = () => {
        card.classList.remove("dragging");
        this.resumeCountdown(card);
      };
      stage.addEventListener("dragstart", onDragStart);
      stage.addEventListener("dragend", onDragEnd);
      card.appendChild(stage);
      const metaRow = document.createElement("div");
      metaRow.className = "meta-row";
      const metaText = document.createElement("div");
      metaText.className = "meta-text";
      const fileName = document.createElement("div");
      fileName.className = "file-name";
      fileName.textContent = payload.filename;
      fileName.title = payload.filename;
      const fileStats = document.createElement("div");
      fileStats.className = "file-stats";
      fileStats.textContent = `${payload.width}\xD7${payload.height} \xB7 ${formatBytes(payload.bytes)}`;
      metaText.appendChild(fileName);
      metaText.appendChild(fileStats);
      metaRow.appendChild(metaText);
      const btnGroup = document.createElement("div");
      btnGroup.className = "btn-group";
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "mini-btn";
      copyBtn.textContent = "Copy";
      copyBtn.addEventListener("click", () => {
        void this.tryCopyBlobToClipboard(pngBlob).then((ok) => {
          copyBtn.textContent = ok ? "Copied" : "Copy";
          window.setTimeout(() => {
            copyBtn.textContent = "Copy";
          }, 1400);
        });
      });
      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = "mini-btn";
      saveBtn.textContent = "Save";
      saveBtn.addEventListener("click", () => {
        this.onDownloadPng(payload.shelfToken);
      });
      btnGroup.appendChild(copyBtn);
      btnGroup.appendChild(saveBtn);
      metaRow.appendChild(btnGroup);
      card.appendChild(metaRow);
      const timerTrack = document.createElement("div");
      timerTrack.className = "timer-track";
      const timerFill = document.createElement("div");
      timerFill.className = "timer-fill";
      timerTrack.appendChild(timerFill);
      card.appendChild(timerTrack);
      card.addEventListener("mouseenter", () => this.pauseCountdown());
      card.addEventListener("mouseleave", () => this.resumeCountdown(card));
      shadow.appendChild(card);
      (document.documentElement || document.body).appendChild(host);
      this.host = host;
      window.addEventListener("pagehide", this.onPageHideBound, { once: true });
      this.remainingMs = AUTO_HIDE_MS;
      this.paused = false;
      this.startCountdown(card);
    }
    async tryCopyBlobToClipboard(pngBlob) {
      try {
        if (typeof navigator !== "undefined" && navigator.clipboard && typeof ClipboardItem !== "undefined") {
          await navigator.clipboard.write([
            new ClipboardItem({ "image/png": pngBlob })
          ]);
          return true;
        }
      } catch {
      }
      return false;
    }
    startCountdown(card) {
      if (this.hideTimer !== null) {
        window.clearTimeout(this.hideTimer);
      }
      this.timerStartedAt = Date.now();
      this.hideTimer = window.setTimeout(() => {
        this.dismiss(card);
      }, this.remainingMs);
    }
    pauseCountdown() {
      if (this.paused) return;
      this.paused = true;
      if (this.hideTimer !== null) {
        window.clearTimeout(this.hideTimer);
        this.hideTimer = null;
        const elapsed = Date.now() - this.timerStartedAt;
        this.remainingMs = Math.max(1200, this.remainingMs - elapsed);
      }
    }
    resumeCountdown(card) {
      if (!this.paused) return;
      this.paused = false;
      this.startCountdown(card);
    }
    dismiss(card) {
      if (this.hideTimer !== null) {
        window.clearTimeout(this.hideTimer);
        this.hideTimer = null;
      }
      card.classList.add("closing");
      window.setTimeout(() => {
        this.disposeCurrent();
      }, 200);
    }
    disposeCurrent() {
      window.removeEventListener("pagehide", this.onPageHideBound);
      if (this.hideTimer !== null) {
        window.clearTimeout(this.hideTimer);
        this.hideTimer = null;
      }
      if (this.activeShelfToken) {
        const token = this.activeShelfToken;
        this.activeShelfToken = null;
        this.onDismissShelf(token);
      }
      if (this.activeBlobUrl) {
        URL.revokeObjectURL(this.activeBlobUrl);
        this.activeBlobUrl = null;
      }
      if (this.host) {
        this.host.remove();
        this.host = null;
      }
      const existing = document.getElementById(DOCK_HOST_ID);
      if (existing) existing.remove();
    }
  };

  // src/content/toast.ts
  var HOST_ID = "contextcraft-toast-host";
  var TOAST_STYLES = `
  :host {
    all: initial;
    position: fixed;
    right: 20px;
    bottom: 20px;
    z-index: 2147483647;
    font-family: "Inter", "SF Pro Text", "Segoe UI", system-ui, -apple-system, sans-serif;
    pointer-events: none;
    -webkit-font-smoothing: antialiased;
  }

  * {
    box-sizing: border-box;
    font-family: inherit;
    box-shadow: none !important;
  }

  .stack {
    display: flex;
    flex-direction: column;
    gap: 10px;
    align-items: flex-end;
  }

  .toast {
    pointer-events: auto;
    width: 328px;
    background: rgba(8, 10, 12, 0.8);
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
    color: #ffffff;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 13px;
    padding: 12px 14px;
    animation: cc-toast-in 0.24s cubic-bezier(0.16, 1, 0.3, 1);
    transition: opacity 0.2s ease, transform 0.2s ease, border-color 0.2s ease;
  }

  .toast.closing {
    opacity: 0;
    transform: translateY(8px) scale(0.98);
  }

  @keyframes cc-toast-in {
    from {
      opacity: 0;
      transform: translateY(10px) scale(0.97);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  .header {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .icon-wrap {
    width: 26px;
    height: 26px;
    border-radius: 8px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.1);
  }

  .icon-wrap svg {
    width: 15px;
    height: 15px;
    display: block;
  }

  .spinner-svg {
    animation: cc-spin 0.9s linear infinite;
  }

  @keyframes cc-spin {
    to { transform: rotate(360deg); }
  }

  .check-path {
    stroke-dasharray: 24;
    stroke-dashoffset: 24;
    animation: cc-draw-check 0.32s cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }

  @keyframes cc-draw-check {
    to { stroke-dashoffset: 0; }
  }

  .title-wrap {
    flex: 1;
    min-width: 0;
  }

  .brand {
    font-size: 11px;
    font-weight: 600;
    letter-spacing: -0.01em;
    background: linear-gradient(135deg, #a3e635 0%, #2dd4bf 100%);
    -webkit-background-clip: text;
    background-clip: text;
    -webkit-text-fill-color: transparent;
    margin-bottom: 1px;
  }

  .label {
    font-size: 13px;
    font-weight: 550;
    color: #ffffff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .action-btn {
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(255, 255, 255, 0.05);
    color: rgba(255, 255, 255, 0.85);
    font-size: 11.5px;
    font-weight: 500;
    padding: 4px 9px;
    border-radius: 7px;
    cursor: pointer;
    transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease, transform 0.12s ease;
    flex-shrink: 0;
  }

  .action-btn:hover {
    background: rgba(255, 255, 255, 0.12);
    border-color: rgba(163, 230, 53, 0.45);
    color: #ffffff;
  }

  .action-btn:active {
    transform: scale(0.96);
  }

  .detail {
    margin-top: 7px;
    font-size: 11.5px;
    color: rgba(255, 255, 255, 0.62);
    line-height: 1.35;
    word-break: break-word;
    font-variant-numeric: tabular-nums;
  }

  .detail.error-text {
    color: #fca5a5;
  }

  .progress-row {
    display: flex;
    align-items: center;
    gap: 9px;
    margin-top: 9px;
  }

  .track {
    flex: 1;
    height: 5px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.12);
    overflow: hidden;
  }

  .fill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #a3e635 0%, #2dd4bf 50%, #a855f7 100%);
    background-size: 180% 100%;
    transition: width 0.22s cubic-bezier(0.22, 1, 0.36, 1);
    animation: cc-bar-flow 2.2s linear infinite;
  }

  .fill.done {
    animation: none;
    background-size: 100% 100%;
  }

  @keyframes cc-bar-flow {
    0% { background-position: 0% 50%; }
    100% { background-position: 180% 50%; }
  }

  .pct {
    font-size: 11.5px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    background: linear-gradient(135deg, #a3e635 0%, #2dd4bf 100%);
    -webkit-background-clip: text;
    background-clip: text;
    -webkit-text-fill-color: transparent;
    min-width: 32px;
    text-align: right;
  }

  @media (prefers-reduced-motion: reduce) {
    * {
      animation: none !important;
      transition: none !important;
    }
  }
`;
  var SVG_NS3 = "http://www.w3.org/2000/svg";
  function createGradientSvg(kind) {
    const svg = document.createElementNS(SVG_NS3, "svg");
    svg.setAttribute("viewBox", "0 0 20 20");
    svg.setAttribute("fill", "none");
    const defs = document.createElementNS(SVG_NS3, "defs");
    const grad = document.createElementNS(SVG_NS3, "linearGradient");
    const gradId = `cc-tg-${kind}`;
    grad.setAttribute("id", gradId);
    grad.setAttribute("x1", "0%");
    grad.setAttribute("y1", "0%");
    grad.setAttribute("x2", "100%");
    grad.setAttribute("y2", "100%");
    const s1 = document.createElementNS(SVG_NS3, "stop");
    s1.setAttribute("offset", "0%");
    s1.setAttribute("stop-color", kind === "error" ? "#f87171" : "#a3e635");
    const s2 = document.createElementNS(SVG_NS3, "stop");
    s2.setAttribute("offset", "100%");
    s2.setAttribute("stop-color", kind === "error" ? "#fb7185" : "#2dd4bf");
    grad.appendChild(s1);
    grad.appendChild(s2);
    defs.appendChild(grad);
    svg.appendChild(defs);
    if (kind === "spinner") {
      svg.setAttribute("class", "spinner-svg");
      const bg = document.createElementNS(SVG_NS3, "circle");
      bg.setAttribute("cx", "10");
      bg.setAttribute("cy", "10");
      bg.setAttribute("r", "7");
      bg.setAttribute("stroke", "rgba(255,255,255,0.16)");
      bg.setAttribute("stroke-width", "2");
      svg.appendChild(bg);
      const arc = document.createElementNS(SVG_NS3, "path");
      arc.setAttribute("d", "M10 3a7 7 0 0 1 7 7");
      arc.setAttribute("stroke", `url(#${gradId})`);
      arc.setAttribute("stroke-width", "2.2");
      arc.setAttribute("stroke-linecap", "round");
      svg.appendChild(arc);
    } else if (kind === "done") {
      const path = document.createElementNS(SVG_NS3, "path");
      path.setAttribute("class", "check-path");
      path.setAttribute("d", "M4.5 10.5L8.2 14.2L15.5 6.5");
      path.setAttribute("stroke", `url(#${gradId})`);
      path.setAttribute("stroke-width", "2.2");
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      svg.appendChild(path);
    } else if (kind === "error") {
      const line = document.createElementNS(SVG_NS3, "path");
      line.setAttribute("d", "M10 5.5v5.5M10 14.2v.4");
      line.setAttribute("stroke", `url(#${gradId})`);
      line.setAttribute("stroke-width", "2.2");
      line.setAttribute("stroke-linecap", "round");
      svg.appendChild(line);
    } else {
      const cross = document.createElementNS(SVG_NS3, "path");
      cross.setAttribute("d", "M6.5 6.5l7 7M13.5 6.5l-7 7");
      cross.setAttribute("stroke", "rgba(255,255,255,0.65)");
      cross.setAttribute("stroke-width", "2");
      cross.setAttribute("stroke-linecap", "round");
      svg.appendChild(cross);
    }
    return svg;
  }
  var ToastManager = class {
    constructor(onCancelJob) {
      this.onCancelJob = onCancelJob;
    }
    shadowRoot = null;
    stackEl = null;
    toastEls = /* @__PURE__ */ new Map();
    dismissTimers = /* @__PURE__ */ new Map();
    ensureHost() {
      if (this.stackEl && document.getElementById(HOST_ID)) {
        return this.stackEl;
      }
      const existing = document.getElementById(HOST_ID);
      if (existing) existing.remove();
      const host = document.createElement("div");
      host.id = HOST_ID;
      const shadow = host.attachShadow({ mode: "closed" });
      const style = document.createElement("style");
      style.textContent = TOAST_STYLES;
      shadow.appendChild(style);
      const stack = document.createElement("div");
      stack.className = "stack";
      shadow.appendChild(stack);
      (document.documentElement || document.body).appendChild(host);
      this.shadowRoot = shadow;
      this.stackEl = stack;
      return stack;
    }
    update(update) {
      const stack = this.ensureHost();
      let toast = this.toastEls.get(update.jobId);
      if (!toast) {
        toast = document.createElement("div");
        toast.className = "toast";
        toast.dataset.jobId = update.jobId;
        stack.appendChild(toast);
        this.toastEls.set(update.jobId, toast);
      }
      const existingTimer = this.dismissTimers.get(update.jobId);
      if (existingTimer !== void 0) {
        window.clearTimeout(existingTimer);
        this.dismissTimers.delete(update.jobId);
      }
      const isDone = update.phase === "done";
      const isError = update.phase === "error";
      const isCancelled = update.phase === "cancelled";
      const isTerminal = isDone || isError || isCancelled;
      toast.classList.remove("closing");
      toast.textContent = "";
      const header = document.createElement("div");
      header.className = "header";
      const iconWrap = document.createElement("div");
      iconWrap.className = "icon-wrap";
      iconWrap.appendChild(
        createGradientSvg(
          isDone ? "done" : isError ? "error" : isCancelled ? "cancelled" : "spinner"
        )
      );
      header.appendChild(iconWrap);
      const titleWrap = document.createElement("div");
      titleWrap.className = "title-wrap";
      const brand = document.createElement("div");
      brand.className = "brand";
      brand.textContent = "ContextCraft \xB7 gif";
      titleWrap.appendChild(brand);
      const label = document.createElement("div");
      label.className = "label";
      label.textContent = update.label;
      label.title = update.label;
      titleWrap.appendChild(label);
      header.appendChild(titleWrap);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "action-btn";
      if (isTerminal) {
        btn.textContent = "Close";
        btn.addEventListener("click", () => this.dismiss(update.jobId));
      } else {
        btn.textContent = "Cancel";
        btn.addEventListener("click", () => this.onCancelJob(update.jobId));
      }
      header.appendChild(btn);
      toast.appendChild(header);
      const detailText = update.error || update.detail;
      if (detailText) {
        const detail = document.createElement("div");
        detail.className = `detail ${isError ? "error-text" : ""}`;
        detail.textContent = detailText;
        toast.appendChild(detail);
      }
      if (!isError && !isCancelled) {
        const progressRow = document.createElement("div");
        progressRow.className = "progress-row";
        const track = document.createElement("div");
        track.className = "track";
        const fill = document.createElement("div");
        fill.className = `fill ${isDone ? "done" : ""}`;
        const clamped = Math.max(0, Math.min(100, Math.round(update.percent)));
        fill.style.width = `${clamped}%`;
        track.appendChild(fill);
        const pct = document.createElement("div");
        pct.className = "pct";
        pct.textContent = `${clamped}%`;
        progressRow.appendChild(track);
        progressRow.appendChild(pct);
        toast.appendChild(progressRow);
      }
      if (isTerminal) {
        const timeoutMs = isError ? 8500 : isDone ? 5e3 : 2200;
        const timer = window.setTimeout(() => this.dismiss(update.jobId), timeoutMs);
        this.dismissTimers.set(update.jobId, timer);
      }
    }
    dismiss(jobId) {
      const timer = this.dismissTimers.get(jobId);
      if (timer !== void 0) {
        window.clearTimeout(timer);
        this.dismissTimers.delete(jobId);
      }
      const toast = this.toastEls.get(jobId);
      if (toast) {
        toast.classList.add("closing");
        window.setTimeout(() => {
          toast.remove();
          this.toastEls.delete(jobId);
          if (this.toastEls.size === 0 && this.shadowRoot) {
            const host = document.getElementById(HOST_ID);
            if (host) host.remove();
            this.shadowRoot = null;
            this.stackEl = null;
          }
        }, 190);
      }
    }
  };

  // src/content/video-finder.ts
  var activeCaptures = /* @__PURE__ */ new Map();
  function findVideoAtPoint(clientX, clientY, directTarget) {
    if (directTarget instanceof HTMLVideoElement) {
      return { video: directTarget, isOverlayHit: false };
    }
    if (directTarget instanceof Element) {
      const closest = directTarget.closest("video");
      if (closest instanceof HTMLVideoElement) {
        return { video: closest, isOverlayHit: false };
      }
    }
    const elements = document.elementsFromPoint(clientX, clientY);
    for (const el of elements) {
      if (el instanceof HTMLVideoElement) {
        return { video: el, isOverlayHit: true };
      }
    }
    const videos = Array.from(document.querySelectorAll("video"));
    let best = null;
    let bestArea = Infinity;
    for (const video of videos) {
      const rect = video.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) continue;
      if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
        const area = rect.width * rect.height;
        if (area < bestArea) {
          bestArea = area;
          best = video;
        }
      }
    }
    return { video: best, isOverlayHit: best !== null };
  }
  function resolveVideoSrcUrl(video, fallbackSrcUrl) {
    if (video) {
      if (video.currentSrc) return video.currentSrc;
      if (video.src) return video.src;
      const source = video.querySelector("source[src]");
      if (source) {
        const attr = source.getAttribute("src");
        if (attr) {
          try {
            return new URL(attr, document.baseURI).href;
          } catch {
            return attr;
          }
        }
      }
    }
    return fallbackSrcUrl;
  }
  function capturePreviewThumbnail(video) {
    if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      return void 0;
    }
    try {
      const maxThumbW = 320;
      const scale = Math.min(1, maxThumbW / video.videoWidth);
      const w = Math.max(2, Math.round(video.videoWidth * scale));
      const h = Math.max(2, Math.round(video.videoHeight * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return void 0;
      ctx.drawImage(video, 0, 0, w, h);
      return canvas.toDataURL("image/jpeg", 0.78);
    } catch {
      return void 0;
    }
  }
  function extractVideoMetadata(video, fallbackSrcUrl) {
    const srcUrl = resolveVideoSrcUrl(video, fallbackSrcUrl);
    const pageUrl = window.location.href;
    if (!video) {
      return {
        found: Boolean(srcUrl),
        srcUrl,
        pageUrl,
        duration: 0,
        width: 640,
        height: 360,
        currentTime: 0,
        isBlob: Boolean(srcUrl?.startsWith("blob:")),
        suggestedFilename: deriveGifFilename(srcUrl, pageUrl)
      };
    }
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    return {
      found: true,
      srcUrl,
      pageUrl,
      duration,
      width: video.videoWidth || Math.round(video.clientWidth) || 640,
      height: video.videoHeight || Math.round(video.clientHeight) || 360,
      currentTime: Number.isFinite(video.currentTime) ? video.currentTime : 0,
      isBlob: Boolean(srcUrl?.startsWith("blob:")),
      posterUrl: video.poster || void 0,
      suggestedFilename: deriveGifFilename(srcUrl, pageUrl),
      previewDataUrl: capturePreviewThumbnail(video)
    };
  }
  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === "string" ? reader.result : "";
        const commaIdx = result.indexOf(",");
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = () => reject(new Error("Failed to read captured video bytes"));
      reader.readAsDataURL(blob);
    });
  }
  function getSupportedRecorderMimeType() {
    const candidates = [
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm"
    ];
    for (const mime of candidates) {
      if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    }
    return "";
  }
  function cancelInPageCapture(jobId) {
    const cancel = activeCaptures.get(jobId);
    if (cancel) {
      cancel();
      activeCaptures.delete(jobId);
    }
  }
  async function captureVideoInPage(jobId, video, options, fallbackSrcUrl) {
    const srcUrl = resolveVideoSrcUrl(video, fallbackSrcUrl);
    const canFetchInPage = Boolean(srcUrl) && (srcUrl.startsWith("blob:") || isSameOriginUrl(srcUrl, window.location.href));
    if (canFetchInPage && srcUrl) {
      try {
        const resp = await fetch(srcUrl, {
          credentials: srcUrl.startsWith("blob:") ? "omit" : "same-origin"
        });
        const contentType = resp.headers.get("content-type");
        if (resp.ok && isAllowedVideoContentType(contentType)) {
          const blob = await resp.blob();
          const maxBinaryBytes = Math.floor(MAX_INPAGE_BASE64_CHARS * 3 / 4);
          if (blob.size > 0 && blob.size <= maxBinaryBytes) {
            const base64Data = await blobToBase64(blob);
            return {
              ok: true,
              mimeType: blob.type || "video/mp4",
              base64Data
            };
          }
        }
      } catch {
      }
    }
    if (!video) {
      return {
        ok: false,
        error: "Could not locate the video element on this page."
      };
    }
    const captureFn = video.captureStream || video.mozCaptureStream;
    if (typeof captureFn !== "function" || typeof MediaRecorder === "undefined") {
      return {
        ok: false,
        error: "This browser or video stream does not allow in-page stream capture."
      };
    }
    const origTime = video.currentTime;
    const origPaused = video.paused;
    const origMuted = video.muted;
    const origLoop = video.loop;
    const totalDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
    const startSec = Math.max(0, Math.min(totalDur - 0.1, options.startTimeSec || 0));
    const endSec = options.endTimeSec && options.endTimeSec > startSec ? Math.min(totalDur, options.endTimeSec) : Math.min(totalDur, startSec + 30);
    const clipDurationMs = Math.max(300, Math.round((endSec - startSec) * 1e3));
    let cancelled = false;
    let recorder = null;
    let stopTimer = null;
    const cleanupVideoState = () => {
      if (stopTimer !== null) {
        window.clearTimeout(stopTimer);
        stopTimer = null;
      }
      video.loop = origLoop;
      video.muted = origMuted;
      try {
        video.currentTime = origTime;
      } catch {
      }
      if (origPaused) {
        video.pause();
      } else {
        void video.play().catch(() => {
        });
      }
    };
    try {
      video.loop = false;
      video.muted = true;
      video.currentTime = startSec;
      await new Promise((resolve) => {
        const done = () => resolve();
        video.addEventListener("seeked", done, { once: true });
        setTimeout(done, 800);
      });
      const stream = captureFn.call(video);
      const videoTracks = stream.getVideoTracks();
      if (videoTracks.length === 0) {
        cleanupVideoState();
        return {
          ok: false,
          error: "Video stream has no capturable video track (possibly DRM-protected)."
        };
      }
      const videoOnlyStream = new MediaStream(videoTracks);
      const mimeType = getSupportedRecorderMimeType();
      recorder = mimeType ? new MediaRecorder(videoOnlyStream, { mimeType, videoBitsPerSecond: 4e6 }) : new MediaRecorder(videoOnlyStream);
      const chunks = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
        }
      };
      const recordedPromise = new Promise((resolve, reject) => {
        if (!recorder) {
          reject(new Error("Recorder unavailable"));
          return;
        }
        recorder.onstop = () => {
          if (cancelled) {
            reject(new Error("Capture cancelled"));
            return;
          }
          resolve(new Blob(chunks, { type: mimeType || "video/webm" }));
        };
        recorder.onerror = () => reject(new Error("MediaRecorder failed while capturing video"));
      });
      activeCaptures.set(jobId, () => {
        cancelled = true;
        if (recorder && recorder.state !== "inactive") {
          recorder.stop();
        }
        cleanupVideoState();
      });
      recorder.start(250);
      await video.play();
      await new Promise((resolve) => {
        const finish = () => {
          video.removeEventListener("ended", finish);
          if (recorder && recorder.state !== "inactive") {
            recorder.stop();
          }
          resolve();
        };
        video.addEventListener("ended", finish, { once: true });
        stopTimer = window.setTimeout(finish, clipDurationMs + 120);
      });
      const recordedBlob = await recordedPromise;
      activeCaptures.delete(jobId);
      cleanupVideoState();
      if (recordedBlob.size === 0) {
        return {
          ok: false,
          error: "Captured video stream was empty (possibly DRM-protected)."
        };
      }
      const base64Data = await blobToBase64(recordedBlob);
      return {
        ok: true,
        mimeType: recordedBlob.type || "video/webm",
        base64Data
      };
    } catch (err) {
      activeCaptures.delete(jobId);
      cleanupVideoState();
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Unable to capture video from this page (may be DRM-protected)."
      };
    }
  }

  // src/content/index.ts
  var lastRightClickedVideo = null;
  var lastHintSent = null;
  var MAX_NATIVE_COPY_ATTEMPTS = 3;
  var NATIVE_COPY_COOLDOWN_MS = 600;
  var NATIVE_COPY_WINDOW_MS = 1e4;
  var pendingNativeImageCopy = null;
  var nativeCopyFallbackTimer = null;
  var nativeCopyListenersAttached = false;
  function sendToBackground(msg) {
    chrome.runtime.sendMessage(msg).catch(() => {
    });
  }
  var toastManager = new ToastManager((jobId) => {
    sendToBackground({ type: "CANCEL_JOB", jobId });
  });
  var customModal = new CustomGifModal();
  var imageDock = new ImageDockManager(
    (shelfToken) => {
      sendToBackground({ type: "DOWNLOAD_SHELF_PNG", shelfToken });
    },
    (shelfToken) => {
      sendToBackground({ type: "DISMISS_IMAGE_SHELF", shelfToken });
    }
  );
  function findImageAtPoint(clientX, clientY, directTarget) {
    if (directTarget instanceof HTMLImageElement) return directTarget;
    if (directTarget instanceof Element) {
      const closest = directTarget.closest("img");
      if (closest instanceof HTMLImageElement) return closest;
    }
    const elements = document.elementsFromPoint(clientX, clientY);
    for (const el of elements) {
      if (el instanceof HTMLImageElement) return el;
    }
    return null;
  }
  function trackPointerMedia(event) {
    const { video, isOverlayHit } = findVideoAtPoint(
      event.clientX,
      event.clientY,
      event.target
    );
    lastRightClickedVideo = video;
    if (lastHintSent !== isOverlayHit) {
      lastHintSent = isOverlayHit;
      sendToBackground({
        type: "CONTEXT_TARGET_HINT",
        hasOverlayVideo: isOverlayHit
      });
    }
  }
  function disarmNativeImageCopyCheck() {
    pendingNativeImageCopy = null;
    if (nativeCopyFallbackTimer !== null) {
      window.clearTimeout(nativeCopyFallbackTimer);
      nativeCopyFallbackTimer = null;
    }
    if (nativeCopyListenersAttached) {
      document.removeEventListener("pointermove", onArmedPointerMove, true);
      window.removeEventListener("focus", onArmedFocus);
      nativeCopyListenersAttached = false;
    }
  }
  function onArmedPointerMove(event) {
    if (!event.isTrusted) return;
    triggerNativeImageCopyCheck();
  }
  function onArmedFocus() {
    triggerNativeImageCopyCheck();
  }
  function armNativeImageCopyCheck(img) {
    disarmNativeImageCopyCheck();
    const imgUrl = img.currentSrc || img.src || void 0;
    const suggestedFilename = derivePngFilename(imgUrl, window.location.href);
    pendingNativeImageCopy = {
      suggestedFilename,
      expiresAt: Date.now() + NATIVE_COPY_WINDOW_MS,
      checking: false,
      attempts: 0,
      lastCheckAt: 0
    };
    document.addEventListener("pointermove", onArmedPointerMove, {
      passive: true,
      capture: true
    });
    window.addEventListener("focus", onArmedFocus);
    nativeCopyListenersAttached = true;
    nativeCopyFallbackTimer = window.setTimeout(() => {
      triggerNativeImageCopyCheck();
    }, 900);
  }
  function triggerNativeImageCopyCheck() {
    const pending = pendingNativeImageCopy;
    if (!pending || pending.checking) return;
    const now = Date.now();
    if (now > pending.expiresAt || pending.attempts >= MAX_NATIVE_COPY_ATTEMPTS) {
      disarmNativeImageCopyCheck();
      return;
    }
    if (now - pending.lastCheckAt < NATIVE_COPY_COOLDOWN_MS) {
      return;
    }
    pending.checking = true;
    pending.attempts++;
    pending.lastCheckAt = now;
    chrome.runtime.sendMessage({
      type: "CHECK_CLIPBOARD_FOR_COPIED_IMAGE",
      suggestedFilename: pending.suggestedFilename
    }).then((res) => {
      const found = Boolean(res?.found);
      if (found || pending.attempts >= MAX_NATIVE_COPY_ATTEMPTS) {
        disarmNativeImageCopyCheck();
      } else if (pendingNativeImageCopy === pending) {
        pending.checking = false;
      }
    }).catch(() => {
      if (pendingNativeImageCopy === pending) {
        pending.checking = false;
      }
    });
  }
  document.addEventListener(
    "mousedown",
    (event) => {
      if (!event.isTrusted) return;
      if (event.button === 2) {
        trackPointerMedia(event);
      } else if (pendingNativeImageCopy) {
        triggerNativeImageCopyCheck();
      }
    },
    true
  );
  document.addEventListener(
    "contextmenu",
    (event) => {
      if (!event.isTrusted) return;
      trackPointerMedia(event);
      const img = findImageAtPoint(event.clientX, event.clientY, event.target);
      if (img) {
        armNativeImageCopyCheck(img);
      } else {
        disarmNativeImageCopyCheck();
      }
    },
    true
  );
  function blobToBase642(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const str = typeof reader.result === "string" ? reader.result : "";
        const idx = str.indexOf(",");
        resolve(idx >= 0 ? str.slice(idx + 1) : str);
      };
      reader.onerror = () => reject(new Error("Failed to read image"));
      reader.readAsDataURL(blob);
    });
  }
  function findSelectedImage() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const anchor = sel.anchorNode;
    if (anchor instanceof HTMLImageElement) return anchor;
    if (anchor instanceof Element) {
      const img = anchor.querySelector("img");
      if (img) return img;
    }
    try {
      const frag = sel.getRangeAt(0).cloneContents();
      const img = frag.querySelector("img");
      if (img instanceof HTMLImageElement && (img.currentSrc || img.src)) {
        return img;
      }
    } catch {
    }
    return null;
  }
  document.addEventListener(
    "copy",
    (event) => {
      if (!event.isTrusted) return;
      const items = event.clipboardData?.items;
      if (items) {
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          if (item.type.startsWith("image/")) {
            const file = item.getAsFile();
            if (file && file.size > 0) {
              void blobToBase642(file).then((base64Data) => {
                sendToBackground({
                  type: "IMAGE_COPIED_BASE64",
                  mimeType: file.type || "image/png",
                  base64Data,
                  suggestedFilename: file.name || void 0
                });
              }).catch(() => {
              });
              return;
            }
          }
        }
      }
      const img = (document.activeElement instanceof HTMLImageElement ? document.activeElement : null) || findSelectedImage();
      if (img) {
        const src = img.currentSrc || img.src;
        if (src) {
          if (src.startsWith("data:image/")) {
            const comma = src.indexOf(",");
            if (comma > 0) {
              const mimeType = src.slice(5, comma).split(";")[0] || "image/png";
              sendToBackground({
                type: "IMAGE_COPIED_BASE64",
                mimeType,
                base64Data: src.slice(comma + 1),
                suggestedFilename: derivePngFilename(void 0, window.location.href)
              });
            }
          } else if (/^https?:\/\//i.test(src)) {
            sendToBackground({
              type: "IMAGE_COPIED_BY_URL",
              imageUrl: src,
              suggestedFilename: derivePngFilename(src, window.location.href)
            });
          }
        }
      }
    },
    true
  );
  chrome.runtime.onMessage.addListener(
    (rawMessage, sender, sendResponse) => {
      if (!rawMessage || typeof rawMessage !== "object") return false;
      if (!isBackgroundSender(sender, chrome.runtime.id, chrome.runtime.getURL(""))) {
        return false;
      }
      switch (rawMessage.type) {
        case "INSPECT_RIGHT_CLICKED_VIDEO": {
          const meta = extractVideoMetadata(
            lastRightClickedVideo,
            rawMessage.fallbackSrcUrl
          );
          sendResponse(meta);
          return false;
        }
        case "OPEN_CUSTOM_GIF_MODAL": {
          const modalToken = rawMessage.modalToken;
          customModal.open(rawMessage.metadata, rawMessage.settings, (options) => {
            sendToBackground({
              type: "START_CUSTOM_GIF_JOB",
              modalToken,
              options
            });
          });
          sendResponse({ ok: true });
          return false;
        }
        case "JOB_PROGRESS_UPDATE": {
          toastManager.update(rawMessage.update);
          return false;
        }
        case "SHOW_IMAGE_SHELF": {
          disarmNativeImageCopyCheck();
          imageDock.show(rawMessage.payload, rawMessage.writeToClipboard);
          sendResponse({ ok: true });
          return false;
        }
        case "CAPTURE_VIDEO_IN_PAGE": {
          void captureVideoInPage(
            rawMessage.jobId,
            lastRightClickedVideo,
            rawMessage.options,
            rawMessage.fallbackSrcUrl
          ).then((result) => {
            sendResponse(result);
          });
          return true;
        }
        case "CANCEL_IN_PAGE_CAPTURE": {
          cancelInPageCapture(rawMessage.jobId);
          return false;
        }
        default:
          return false;
      }
    }
  );
})();
