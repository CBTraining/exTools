import {
  computeEffectiveGifDuration,
  estimateGifBytes,
  scaleDimensions,
} from '../offscreen/size-planner.js';
import { formatBytes } from '../shared/storage.js';
import type {
  ExtensionSettings,
  GifConversionOptions,
  GifPlaybackMode,
  VideoTargetMetadata,
} from '../shared/types.js';
import { SYSTEM_FONT_FAMILY } from '../shared/theme.js';

const MODAL_HOST_ID = 'extools-custom-modal-host';

const MODAL_STYLES = `
  :host {
    all: initial;
    position: fixed;
    inset: 0;
    z-index: 2147483647;
    font-family: ${SYSTEM_FONT_FAMILY};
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
    background: rgba(0, 0, 0, 0.9);
    backdrop-filter: blur(20px);
    -webkit-backdrop-filter: blur(20px);
    color: #ffffff;
    border: 1px solid rgba(255, 255, 255, 0.13);
    border-radius: 18px;
    padding: 18px 20px 20px;
    animation: cc-modal-in 0.22s cubic-bezier(0.16, 1, 0.3, 1);
  }

  .modal::-webkit-scrollbar {
    width: 6px;
  }

  .modal::-webkit-scrollbar-track {
    background: transparent;
    margin: 8px 0;
  }

  .modal::-webkit-scrollbar-thumb {
    background: rgba(255, 255, 255, 0.18);
    border-radius: 999px;
  }

  .modal::-webkit-scrollbar-thumb:hover {
    background: rgba(45, 212, 191, 0.55);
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
    color: #ffffff;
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

const SVG_NS = 'http://www.w3.org/2000/svg';

function createPlayIconSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('fill', 'none');

  const defs = document.createElementNS(SVG_NS, 'defs');
  const grad = document.createElementNS(SVG_NS, 'linearGradient');
  grad.setAttribute('id', 'cc-modal-grad');
  grad.setAttribute('x1', '0%');
  grad.setAttribute('y1', '0%');
  grad.setAttribute('x2', '100%');
  grad.setAttribute('y2', '100%');

  const s1 = document.createElementNS(SVG_NS, 'stop');
  s1.setAttribute('offset', '0%');
  s1.setAttribute('stop-color', '#a3e635');
  const s2 = document.createElementNS(SVG_NS, 'stop');
  s2.setAttribute('offset', '100%');
  s2.setAttribute('stop-color', '#2dd4bf');
  grad.appendChild(s1);
  grad.appendChild(s2);
  defs.appendChild(grad);
  svg.appendChild(defs);

  const play = document.createElementNS(SVG_NS, 'path');
  play.setAttribute('d', 'M6.5 4.8L15.2 10L6.5 15.2V4.8Z');
  play.setAttribute('fill', 'url(#cc-modal-grad)');
  svg.appendChild(play);

  return svg;
}

export class CustomGifModal {
  private host: HTMLDivElement | null = null;
  private onKeyDownBound: ((e: KeyboardEvent) => void) | null = null;

  open(
    metadata: VideoTargetMetadata,
    settings: ExtensionSettings,
    onSubmit: (options: GifConversionOptions) => void
  ): void {
    this.close();

    const host = document.createElement('div');
    host.id = MODAL_HOST_ID;
    const shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = MODAL_STYLES;
    shadow.appendChild(style);

    const duration = metadata.duration > 0 ? metadata.duration : 15;
    const defaultEnd =
      settings.gifDefaults.maxDurationSec > 0
        ? Math.min(duration, settings.gifDefaults.maxDurationSec)
        : duration;

    const state = {
      startSec: 0,
      endSec: Number(defaultEnd.toFixed(1)),
      speed: 1 as number,
      playbackMode: 'normal' as GifPlaybackMode,
      fps: settings.gifDefaults.fps,
      maxWidth: settings.gifDefaults.maxWidth,
      maxColors: settings.gifDefaults.maxColors,
      dither: settings.gifDefaults.dither,
      sizeCapMode: '50' as 'none' | '8' | '10' | '25' | '50' | 'custom',
      customMb: settings.gifDefaults.sizeCapMb || 50,
      filename: metadata.suggestedFilename || 'clip.gif',
    };

    const backdrop = document.createElement('div');
    backdrop.className = 'backdrop';
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) this.close();
    });

    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-label', 'Save as gif (custom)');

    const topBar = document.createElement('div');
    topBar.className = 'top-bar';

    const titleGroup = document.createElement('div');
    titleGroup.className = 'title-group';

    const logoBadge = document.createElement('div');
    logoBadge.className = 'logo-badge';
    logoBadge.appendChild(createPlayIconSvg());

    const headingWrap = document.createElement('div');
    const h2 = document.createElement('h2');
    h2.textContent = 'Save as gif (custom)';
    const subtitle = document.createElement('div');
    subtitle.className = 'subtitle';
    subtitle.textContent = 'Trim, adjust speed or loop mode, and set a file-size cap';
    headingWrap.appendChild(h2);
    headingWrap.appendChild(subtitle);

    titleGroup.appendChild(logoBadge);
    titleGroup.appendChild(headingWrap);
    topBar.appendChild(titleGroup);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'close-btn';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => this.close());
    topBar.appendChild(closeBtn);
    modal.appendChild(topBar);

    // Preview card
    const previewCard = document.createElement('div');
    previewCard.className = 'preview-card';
    if (metadata.previewDataUrl) {
      const img = document.createElement('img');
      img.className = 'thumb';
      img.src = metadata.previewDataUrl;
      img.alt = 'Video preview';
      previewCard.appendChild(img);
    } else {
      const ph = document.createElement('div');
      ph.className = 'thumb-placeholder';
      ph.textContent = 'video';
      previewCard.appendChild(ph);
    }

    const metaInfo = document.createElement('div');
    metaInfo.className = 'meta-info';
    const metaTitle = document.createElement('div');
    metaTitle.style.fontSize = '12.5px';
    metaTitle.style.fontWeight = '550';
    metaTitle.style.whiteSpace = 'nowrap';
    metaTitle.style.overflow = 'hidden';
    metaTitle.style.textOverflow = 'ellipsis';
    metaTitle.textContent = metadata.suggestedFilename;
    metaInfo.appendChild(metaTitle);

    const pills = document.createElement('div');
    pills.className = 'meta-pills';
    const dimPill = document.createElement('span');
    dimPill.className = 'pill';
    dimPill.textContent = `${metadata.width}×${metadata.height}`;
    pills.appendChild(dimPill);

    const durPill = document.createElement('span');
    durPill.className = 'pill';
    durPill.textContent =
      metadata.duration > 0 ? `${metadata.duration.toFixed(1)}s` : 'Live stream';
    pills.appendChild(durPill);

    if (metadata.isBlob) {
      const blobPill = document.createElement('span');
      blobPill.className = 'pill';
      blobPill.textContent = 'Stream capture';
      pills.appendChild(blobPill);
    }
    metaInfo.appendChild(pills);
    previewCard.appendChild(metaInfo);
    modal.appendChild(previewCard);

    const estimateBar = document.createElement('div');
    estimateBar.className = 'estimate-bar';
    const estimateLabel = document.createElement('span');
    estimateLabel.style.color = 'rgba(255, 255, 255, 0.62)';
    const estimateVal = document.createElement('span');
    estimateVal.className = 'estimate-value';
    estimateBar.appendChild(estimateLabel);
    estimateBar.appendChild(estimateVal);

    const getEffectiveCapBytes = (): number | undefined => {
      if (state.sizeCapMode === 'none') return undefined;
      const mb =
        state.sizeCapMode === 'custom'
          ? Math.max(0.5, state.customMb)
          : Number(state.sizeCapMode);
      return Math.round(mb * 1024 * 1024);
    };

    const refreshEstimate = () => {
      const clipDur = Math.max(0.1, state.endSec - state.startSec);
      const effectiveDur = computeEffectiveGifDuration(
        clipDur,
        state.speed,
        state.playbackMode
      );
      const targetW =
        state.maxWidth > 0 ? state.maxWidth : Math.min(metadata.width, 1280);
      const dims = scaleDimensions(metadata.width, metadata.height, targetW);
      const rawEst = estimateGifBytes(
        dims.width,
        dims.height,
        effectiveDur,
        state.fps,
        state.maxColors
      );
      const capBytes = getEffectiveCapBytes();

      const modeSuffix =
        state.playbackMode !== 'normal' ? ` · ${state.playbackMode}` : '';
      const speedSuffix = state.speed !== 1 ? ` · ${state.speed}×` : '';
      estimateLabel.textContent = `${effectiveDur.toFixed(1)}s · ${dims.width}×${dims.height} · ${state.fps} fps${speedSuffix}${modeSuffix}`;
      if (capBytes && rawEst > capBytes) {
        estimateVal.className = 'estimate-value capped';
        estimateVal.textContent = `Auto-fit < ${formatBytes(capBytes)}`;
      } else {
        estimateVal.className = 'estimate-value';
        estimateVal.textContent = `~${formatBytes(rawEst)}`;
      }
    };

    // Trim section
    const trimSection = document.createElement('div');
    trimSection.className = 'section';
    const trimHead = document.createElement('div');
    trimHead.className = 'section-head';
    const trimLabel = document.createElement('label');
    trimLabel.textContent = 'Trim range (seconds)';
    trimHead.appendChild(trimLabel);

    const quickTrimWrap = document.createElement('div');
    quickTrimWrap.style.display = 'flex';
    quickTrimWrap.style.gap = '10px';
    if (metadata.currentTime > 0.2) {
      const useCurBtn = document.createElement('button');
      useCurBtn.type = 'button';
      useCurBtn.className = 'quick-link';
      useCurBtn.textContent = `Start @ ${metadata.currentTime.toFixed(1)}s`;
      useCurBtn.addEventListener('click', () => {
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
    const fullBtn = document.createElement('button');
    fullBtn.type = 'button';
    fullBtn.className = 'quick-link';
    fullBtn.textContent = 'Full video';
    fullBtn.addEventListener('click', () => {
      state.startSec = 0;
      state.endSec = Number(duration.toFixed(1));
      startInput.value = '0';
      endInput.value = String(state.endSec);
      refreshEstimate();
    });
    quickTrimWrap.appendChild(fullBtn);
    trimHead.appendChild(quickTrimWrap);
    trimSection.appendChild(trimHead);

    const trimGrid = document.createElement('div');
    trimGrid.className = 'trim-grid';

    const startInput = document.createElement('input');
    startInput.type = 'number';
    startInput.className = 'input-box';
    startInput.min = '0';
    startInput.max = String(Math.max(0.1, duration - 0.1));
    startInput.step = '0.1';
    startInput.value = String(state.startSec);
    startInput.placeholder = 'Start (s)';
    startInput.addEventListener('input', () => {
      state.startSec = Math.max(0, Number(startInput.value) || 0);
      refreshEstimate();
    });

    const endInput = document.createElement('input');
    endInput.type = 'number';
    endInput.className = 'input-box';
    endInput.min = '0.2';
    endInput.max = String(Math.max(1, duration));
    endInput.step = '0.1';
    endInput.value = String(state.endSec);
    endInput.placeholder = 'End (s)';
    endInput.addEventListener('input', () => {
      state.endSec = Math.max(state.startSec + 0.2, Number(endInput.value) || duration);
      refreshEstimate();
    });

    trimGrid.appendChild(startInput);
    trimGrid.appendChild(endInput);
    trimSection.appendChild(trimGrid);
    modal.appendChild(trimSection);

    function addChipGroup<T extends string | number>(
      title: string,
      items: { label: string; value: T }[],
      initial: T,
      onSelect: (val: T) => void
    ): HTMLDivElement {
      const sec = document.createElement('div');
      sec.className = 'section';
      const head = document.createElement('div');
      head.className = 'section-head';
      const lbl = document.createElement('label');
      lbl.textContent = title;
      head.appendChild(lbl);
      sec.appendChild(head);

      const row = document.createElement('div');
      row.className = 'chip-row';
      const buttons: HTMLButtonElement[] = [];

      for (const item of items) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = `chip ${item.value === initial ? 'active' : ''}`;
        chip.textContent = item.label;
        chip.addEventListener('click', () => {
          for (const b of buttons) b.classList.remove('active');
          chip.classList.add('active');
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
      'Speed',
      [
        { label: '0.5×', value: 0.5 },
        { label: '1×', value: 1 },
        { label: '1.5×', value: 1.5 },
        { label: '2×', value: 2 },
      ],
      state.speed,
      (v) => {
        state.speed = v;
      }
    );

    addChipGroup(
      'Playback',
      [
        { label: 'Normal', value: 'normal' as GifPlaybackMode },
        { label: 'Reverse', value: 'reverse' as GifPlaybackMode },
        { label: 'Boomerang', value: 'boomerang' as GifPlaybackMode },
      ],
      state.playbackMode,
      (v) => {
        state.playbackMode = v;
      }
    );

    addChipGroup(
      'Frame rate',
      [8, 10, 12, 15, 20, 24].map((v) => ({ label: `${v} fps`, value: v })),
      state.fps,
      (v) => {
        state.fps = v;
      }
    );

    addChipGroup(
      'Max width',
      [
        { label: 'Original', value: 0 },
        { label: '720px', value: 720 },
        { label: '640px', value: 640 },
        { label: '480px', value: 480 },
        { label: '360px', value: 360 },
      ],
      state.maxWidth,
      (v) => {
        state.maxWidth = v;
      }
    );

    const palSec = addChipGroup(
      'Color palette',
      [
        { label: 'High (256)', value: 256 },
        { label: 'Balanced (128)', value: 128 },
        { label: 'Compact (64)', value: 64 },
      ],
      state.maxColors,
      (v) => {
        state.maxColors = v;
      }
    );

    const ditherRow = document.createElement('div');
    ditherRow.style.marginTop = '8px';
    const ditherLbl = document.createElement('label');
    ditherLbl.className = 'toggle-label';
    const ditherCheck = document.createElement('input');
    ditherCheck.type = 'checkbox';
    ditherCheck.checked = state.dither;
    ditherCheck.addEventListener('change', () => {
      state.dither = ditherCheck.checked;
    });
    ditherLbl.appendChild(ditherCheck);
    ditherLbl.appendChild(document.createTextNode('Ordered dithering (smoother gradients)'));
    ditherRow.appendChild(ditherLbl);
    palSec.appendChild(ditherRow);

    const customMbWrap = document.createElement('div');
    customMbWrap.className = 'custom-mb-wrap';
    customMbWrap.style.display = 'none';
    const customMbInput = document.createElement('input');
    customMbInput.type = 'number';
    customMbInput.className = 'input-box';
    customMbInput.min = '0.5';
    customMbInput.max = '500';
    customMbInput.step = '0.5';
    customMbInput.value = String(state.customMb);
    customMbInput.style.width = '110px';
    customMbInput.addEventListener('input', () => {
      state.customMb = Math.max(0.5, Number(customMbInput.value) || 50);
      refreshEstimate();
    });
    const customMbUnit = document.createElement('span');
    customMbUnit.className = 'hint';
    customMbUnit.textContent = 'mb maximum file size';
    customMbWrap.appendChild(customMbInput);
    customMbWrap.appendChild(customMbUnit);

    const capSec = addChipGroup(
      'File size limit',
      [
        { label: 'No limit', value: 'none' as const },
        { label: '< 8 mb', value: '8' as const },
        { label: '< 10 mb', value: '10' as const },
        { label: '< 25 mb', value: '25' as const },
        { label: '< 50 mb', value: '50' as const },
        { label: 'Custom', value: 'custom' as const },
      ],
      state.sizeCapMode,
      (v) => {
        state.sizeCapMode = v;
        customMbWrap.style.display = v === 'custom' ? 'flex' : 'none';
      }
    );
    capSec.appendChild(customMbWrap);

    const fileSec = document.createElement('div');
    fileSec.className = 'section';
    const fileHead = document.createElement('div');
    fileHead.className = 'section-head';
    const fileLbl = document.createElement('label');
    fileLbl.textContent = 'Output filename';
    fileHead.appendChild(fileLbl);
    fileSec.appendChild(fileHead);
    const fileInput = document.createElement('input');
    fileInput.type = 'text';
    fileInput.className = 'input-box';
    fileInput.value = state.filename;
    fileInput.addEventListener('input', () => {
      state.filename = fileInput.value.trim() || 'clip.gif';
    });
    fileSec.appendChild(fileInput);
    modal.appendChild(fileSec);

    modal.appendChild(estimateBar);
    refreshEstimate();

    const footer = document.createElement('div');
    footer.className = 'footer';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn-secondary';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', () => this.close());

    const convertBtn = document.createElement('button');
    convertBtn.type = 'button';
    convertBtn.className = 'btn-primary';
    convertBtn.textContent = 'Convert & save gif';
    convertBtn.addEventListener('click', () => {
      const opts: GifConversionOptions = {
        fps: state.fps,
        maxWidth: state.maxWidth,
        maxColors: state.maxColors,
        dither: state.dither,
        startTimeSec: Math.max(0, state.startSec),
        endTimeSec: Math.max(state.startSec + 0.2, state.endSec),
        speed: state.speed,
        playbackMode: state.playbackMode,
        maxBytes: getEffectiveCapBytes(),
        filename: state.filename.endsWith('.gif')
          ? state.filename
          : `${state.filename}.gif`,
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

    this.onKeyDownBound = (e: KeyboardEvent) => {
      if (e.key === 'Escape') this.close();
    };
    window.addEventListener('keydown', this.onKeyDownBound, true);
  }

  close(): void {
    if (this.onKeyDownBound) {
      window.removeEventListener('keydown', this.onKeyDownBound, true);
      this.onKeyDownBound = null;
    }
    if (this.host) {
      this.host.remove();
      this.host = null;
    }
    const leftover = document.getElementById(MODAL_HOST_ID);
    if (leftover) leftover.remove();
  }
}
