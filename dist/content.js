"use strict";
(() => {
  // src/shared/security.ts
  var MAX_FETCH_VIDEO_BYTES = 300 * 1024 * 1024;
  var MAX_INPAGE_BASE64_CHARS = 70 * 1024 * 1024;
  var MODAL_TOKEN_TTL_MS = 10 * 60 * 1e3;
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

  // src/shared/storage.ts
  var WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
    if (bytes < 1024) return `${Math.round(bytes)} B`;
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb.toFixed(1)} KB`;
    const mb = kb / 1024;
    return `${mb.toFixed(2)} MB`;
  }
  function sanitizeFilename(raw, fallback = "video") {
    let cleaned = String(raw || "").replace(/[<>:"/\\|?*\u0000-\u001F\u007F]/g, "_").replace(/\.\.+/g, "_").replace(/\s+/g, "_").replace(/_+/g, "_").replace(/^[_.-]+|[_.-]+$/g, "").slice(0, 80);
    if (!cleaned || WINDOWS_RESERVED_NAMES.test(cleaned)) {
      cleaned = fallback;
    }
    return cleaned;
  }
  function deriveGifFilename(srcUrl, pageUrl) {
    const candidates = [srcUrl, pageUrl].filter(Boolean);
    for (const candidate of candidates) {
      try {
        const url = new URL(candidate);
        if (url.protocol === "blob:") continue;
        const segments = url.pathname.split("/").filter(Boolean);
        const last = segments[segments.length - 1];
        if (last) {
          const stem = decodeURIComponent(last).replace(/\.[a-z0-9]{1,6}$/i, "");
          const clean = sanitizeFilename(stem, "");
          if (clean && clean.length >= 2 && !/^(index|watch|embed|video|media)$/i.test(clean)) {
            return `${clean}.gif`;
          }
        }
        const host = url.hostname.replace(/^www\./, "").split(".")[0];
        if (host) {
          return `${sanitizeFilename(host, "clip")}_${Date.now().toString(36)}.gif`;
        }
      } catch {
      }
    }
    return `clip_${Date.now().toString(36)}.gif`;
  }

  // src/content/custom-modal.ts
  var MODAL_HOST_ID = "contextcraft-custom-modal-host";
  var MODAL_STYLES = `
  :host {
    all: initial;
    position: fixed;
    inset: 0;
    z-index: 2147483647;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
  }

  .backdrop {
    position: fixed;
    inset: 0;
    background: rgba(5, 8, 18, 0.68);
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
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
    max-width: 460px;
    max-height: 92vh;
    overflow-y: auto;
    background: #10131f;
    color: #f8fafc;
    border: 1px solid rgba(148, 163, 184, 0.22);
    border-radius: 18px;
    box-shadow: 0 28px 64px rgba(0, 0, 0, 0.55);
    padding: 18px 20px 20px;
    box-sizing: border-box;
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

  .logo-dot {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    background: linear-gradient(135deg, #6366f1, #8b5cf6);
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 800;
    font-size: 13px;
    color: #fff;
  }

  h2 {
    margin: 0;
    font-size: 15px;
    font-weight: 700;
    color: #f8fafc;
  }

  .subtitle {
    font-size: 11.5px;
    color: #94a3b8;
    margin-top: 1px;
  }

  .close-btn {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.2);
    background: rgba(255, 255, 255, 0.04);
    color: #94a3b8;
    font-size: 16px;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .close-btn:hover {
    background: rgba(255, 255, 255, 0.12);
    color: #fff;
  }

  .preview-card {
    display: flex;
    gap: 12px;
    align-items: center;
    background: rgba(30, 41, 59, 0.52);
    border: 1px solid rgba(148, 163, 184, 0.14);
    border-radius: 12px;
    padding: 10px;
    margin-bottom: 14px;
  }

  .thumb {
    width: 88px;
    height: 54px;
    border-radius: 8px;
    object-fit: cover;
    background: #1e293b;
    flex-shrink: 0;
  }

  .thumb-placeholder {
    width: 88px;
    height: 54px;
    border-radius: 8px;
    background: linear-gradient(135deg, #1e293b, #312e81);
    display: flex;
    align-items: center;
    justify-content: center;
    color: #a5b4fc;
    font-size: 12px;
    font-weight: 700;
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
    margin-top: 4px;
  }

  .pill {
    font-size: 11px;
    font-weight: 600;
    padding: 2px 7px;
    border-radius: 999px;
    background: rgba(99, 102, 241, 0.16);
    color: #c7d2fe;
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
    font-weight: 600;
    color: #cbd5e1;
  }

  .hint {
    font-size: 11px;
    color: #94a3b8;
  }

  .trim-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }

  .input-box {
    width: 100%;
    box-sizing: border-box;
    background: rgba(15, 23, 42, 0.9);
    border: 1px solid rgba(148, 163, 184, 0.24);
    border-radius: 9px;
    padding: 7px 10px;
    color: #f8fafc;
    font-size: 13px;
    outline: none;
  }

  .input-box:focus {
    border-color: #818cf8;
    box-shadow: 0 0 0 2px rgba(99, 102, 241, 0.25);
  }

  .chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .chip {
    border: 1px solid rgba(148, 163, 184, 0.24);
    background: rgba(255, 255, 255, 0.04);
    color: #cbd5e1;
    border-radius: 8px;
    padding: 5px 10px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.14s;
  }

  .chip:hover {
    background: rgba(255, 255, 255, 0.1);
    color: #fff;
  }

  .chip.active {
    background: linear-gradient(135deg, #6366f1, #7c3aed);
    border-color: transparent;
    color: #ffffff;
    box-shadow: 0 4px 12px rgba(99, 102, 241, 0.35);
  }

  .inline-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .toggle-label {
    display: flex;
    align-items: center;
    gap: 8px;
    cursor: pointer;
    font-size: 12px;
    color: #cbd5e1;
  }

  .estimate-bar {
    background: rgba(30, 41, 59, 0.6);
    border: 1px solid rgba(148, 163, 184, 0.16);
    border-radius: 10px;
    padding: 9px 12px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin: 14px 0 15px;
    font-size: 12px;
  }

  .estimate-value {
    font-weight: 700;
    color: #38efba;
  }

  .estimate-value.capped {
    color: #fbbf24;
  }

  .footer {
    display: flex;
    gap: 10px;
    justify-content: flex-end;
  }

  .btn-secondary {
    border: 1px solid rgba(148, 163, 184, 0.25);
    background: rgba(255, 255, 255, 0.05);
    color: #e2e8f0;
    padding: 9px 14px;
    border-radius: 10px;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }

  .btn-secondary:hover {
    background: rgba(255, 255, 255, 0.12);
  }

  .btn-primary {
    border: none;
    background: linear-gradient(135deg, #6366f1, #8b5cf6);
    color: #ffffff;
    padding: 9px 18px;
    border-radius: 10px;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
    box-shadow: 0 8px 20px rgba(99, 102, 241, 0.38);
  }

  .btn-primary:hover {
    filter: brightness(1.08);
  }

  .quick-link {
    background: none;
    border: none;
    color: #818cf8;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    padding: 0;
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
`;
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
      modal.setAttribute("aria-label", "Save as GIF (Custom)");
      const topBar = document.createElement("div");
      topBar.className = "top-bar";
      const titleGroup = document.createElement("div");
      titleGroup.className = "title-group";
      const logoDot = document.createElement("div");
      logoDot.className = "logo-dot";
      logoDot.textContent = "G";
      const headingWrap = document.createElement("div");
      const h2 = document.createElement("h2");
      h2.textContent = "Save as GIF (Custom)";
      const subtitle = document.createElement("div");
      subtitle.className = "subtitle";
      subtitle.textContent = "Trim, tune quality, or enforce a strict file-size cap";
      headingWrap.appendChild(h2);
      headingWrap.appendChild(subtitle);
      titleGroup.appendChild(logoDot);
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
        ph.className = "thumb-placeholder";
        ph.textContent = "VIDEO";
        previewCard.appendChild(ph);
      }
      const metaInfo = document.createElement("div");
      metaInfo.className = "meta-info";
      const metaTitle = document.createElement("div");
      metaTitle.style.fontSize = "12.5px";
      metaTitle.style.fontWeight = "600";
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
      durPill.textContent = metadata.duration > 0 ? `${metadata.duration.toFixed(1)}s` : "Live / stream";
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
      estimateLabel.style.color = "#94a3b8";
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
        estimateLabel.textContent = `Clip ${clipDur.toFixed(1)}s \xB7 ${dims.width}\xD7${dims.height} @ ${state.fps} fps`;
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
      trimLabel.textContent = "Trim Range (seconds)";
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
        "Frame Rate (FPS)",
        [8, 10, 12, 15, 20, 24].map((v) => ({ label: `${v} fps`, value: v })),
        state.fps,
        (v) => {
          state.fps = v;
        }
      );
      addChipGroup(
        "Resolution (Max Width)",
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
        "Color Palette",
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
      customMbInput.min = "1";
      customMbInput.max = "500";
      customMbInput.step = "1";
      customMbInput.value = String(state.customMb);
      customMbInput.style.width = "110px";
      customMbInput.addEventListener("input", () => {
        state.customMb = Math.max(1, Number(customMbInput.value) || 50);
        refreshEstimate();
      });
      const customMbUnit = document.createElement("span");
      customMbUnit.className = "hint";
      customMbUnit.textContent = "MB maximum file size";
      customMbWrap.appendChild(customMbInput);
      customMbWrap.appendChild(customMbUnit);
      const capSec = addChipGroup(
        "File Size Limit",
        [
          { label: "No limit", value: "none" },
          { label: "< 8 MB", value: "8" },
          { label: "< 10 MB", value: "10" },
          { label: "< 25 MB", value: "25" },
          { label: "< 50 MB", value: "50" },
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
      fileLbl.textContent = "Output Filename";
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
      convertBtn.textContent = "Convert & Save GIF";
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

  // src/content/toast.ts
  var HOST_ID = "contextcraft-toast-host";
  var TOAST_STYLES = `
  :host {
    all: initial;
    position: fixed;
    right: 20px;
    bottom: 20px;
    z-index: 2147483647;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
    pointer-events: none;
  }

  .stack {
    display: flex;
    flex-direction: column;
    gap: 10px;
    align-items: flex-end;
  }

  .toast {
    pointer-events: auto;
    width: 336px;
    background: rgba(15, 17, 26, 0.94);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    color: #f8fafc;
    border: 1px solid rgba(148, 163, 184, 0.22);
    border-radius: 14px;
    padding: 13px 15px;
    box-shadow: 0 18px 40px rgba(0, 0, 0, 0.42), 0 0 0 1px rgba(255, 255, 255, 0.04) inset;
    animation: cc-slide-in 0.22s cubic-bezier(0.16, 1, 0.3, 1);
  }

  @keyframes cc-slide-in {
    from {
      opacity: 0;
      transform: translateY(12px) scale(0.97);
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

  .badge {
    width: 26px;
    height: 26px;
    border-radius: 8px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    background: linear-gradient(135deg, #6366f1, #8b5cf6);
    color: #fff;
    font-weight: 700;
    font-size: 12px;
  }

  .badge.done {
    background: linear-gradient(135deg, #10b981, #059669);
  }

  .badge.error {
    background: linear-gradient(135deg, #ef4444, #dc2626);
  }

  .badge.cancelled {
    background: rgba(100, 116, 139, 0.55);
  }

  .spinner {
    width: 14px;
    height: 14px;
    border: 2px solid rgba(255, 255, 255, 0.3);
    border-top-color: #ffffff;
    border-radius: 50%;
    animation: cc-spin 0.75s linear infinite;
  }

  @keyframes cc-spin {
    to { transform: rotate(360deg); }
  }

  .title-wrap {
    flex: 1;
    min-width: 0;
  }

  .brand {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #a5b4fc;
    margin-bottom: 1px;
  }

  .label {
    font-size: 13px;
    font-weight: 600;
    color: #f8fafc;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .action-btn {
    border: 1px solid rgba(148, 163, 184, 0.25);
    background: rgba(255, 255, 255, 0.06);
    color: #cbd5e1;
    font-size: 11px;
    font-weight: 600;
    padding: 4px 9px;
    border-radius: 7px;
    cursor: pointer;
    transition: background 0.15s, color 0.15s, border-color 0.15s;
    flex-shrink: 0;
  }

  .action-btn:hover {
    background: rgba(255, 255, 255, 0.14);
    color: #ffffff;
    border-color: rgba(148, 163, 184, 0.45);
  }

  .detail {
    margin-top: 7px;
    font-size: 11.5px;
    color: #94a3b8;
    line-height: 1.35;
    word-break: break-word;
  }

  .detail.error-text {
    color: #fca5a5;
  }

  .progress-row {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 9px;
  }

  .track {
    flex: 1;
    height: 6px;
    border-radius: 999px;
    background: rgba(148, 163, 184, 0.2);
    overflow: hidden;
  }

  .fill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #6366f1, #a855f7, #38efba);
    transition: width 0.2s ease-out;
  }

  .fill.done {
    background: linear-gradient(90deg, #10b981, #34d399);
  }

  .pct {
    font-size: 11px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: #cbd5e1;
    min-width: 32px;
    text-align: right;
  }
`;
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
      toast.textContent = "";
      const header = document.createElement("div");
      header.className = "header";
      const badge = document.createElement("div");
      badge.className = `badge ${isDone ? "done" : isError ? "error" : isCancelled ? "cancelled" : ""}`;
      if (isDone) {
        badge.textContent = "\u2713";
      } else if (isError) {
        badge.textContent = "!";
      } else if (isCancelled) {
        badge.textContent = "\xD7";
      } else {
        const spinner = document.createElement("div");
        spinner.className = "spinner";
        badge.appendChild(spinner);
      }
      header.appendChild(badge);
      const titleWrap = document.createElement("div");
      titleWrap.className = "title-wrap";
      const brand = document.createElement("div");
      brand.className = "brand";
      brand.textContent = "ContextCraft \xB7 GIF";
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
        const timeoutMs = isError ? 9e3 : isDone ? 5500 : 2500;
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
        toast.remove();
        this.toastEls.delete(jobId);
      }
      if (this.toastEls.size === 0 && this.shadowRoot) {
        const host = document.getElementById(HOST_ID);
        if (host) host.remove();
        this.shadowRoot = null;
        this.stackEl = null;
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
  function sendToBackground(msg) {
    chrome.runtime.sendMessage(msg).catch(() => {
    });
  }
  var toastManager = new ToastManager((jobId) => {
    sendToBackground({ type: "CANCEL_JOB", jobId });
  });
  var customModal = new CustomGifModal();
  function trackPointerVideo(event) {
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
  document.addEventListener(
    "mousedown",
    (event) => {
      if (event.button === 2) {
        trackPointerVideo(event);
      }
    },
    true
  );
  document.addEventListener(
    "contextmenu",
    (event) => {
      trackPointerVideo(event);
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
