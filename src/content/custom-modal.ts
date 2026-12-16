import { estimateGifBytes, scaleDimensions } from '../offscreen/size-planner.js';
import { formatBytes } from '../shared/storage.js';
import type {
  ExtensionSettings,
  GifConversionOptions,
  VideoTargetMetadata,
} from '../shared/types.js';

const MODAL_HOST_ID = 'contextcraft-custom-modal-host';

const MODAL_STYLES = `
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
    modal.setAttribute('aria-label', 'Save as GIF (Custom)');

    // Top bar (built strictly with DOM nodes, zero innerHTML)
    const topBar = document.createElement('div');
    topBar.className = 'top-bar';

    const titleGroup = document.createElement('div');
    titleGroup.className = 'title-group';

    const logoDot = document.createElement('div');
    logoDot.className = 'logo-dot';
    logoDot.textContent = 'G';

    const headingWrap = document.createElement('div');
    const h2 = document.createElement('h2');
    h2.textContent = 'Save as GIF (Custom)';
    const subtitle = document.createElement('div');
    subtitle.className = 'subtitle';
    subtitle.textContent = 'Trim, tune quality, or enforce a strict file-size cap';
    headingWrap.appendChild(h2);
    headingWrap.appendChild(subtitle);

    titleGroup.appendChild(logoDot);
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
      ph.textContent = 'VIDEO';
      previewCard.appendChild(ph);
    }

    const metaInfo = document.createElement('div');
    metaInfo.className = 'meta-info';
    const metaTitle = document.createElement('div');
    metaTitle.style.fontSize = '12.5px';
    metaTitle.style.fontWeight = '600';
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
    durPill.textContent = metadata.duration > 0 ? `${metadata.duration.toFixed(1)}s` : 'Live / stream';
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

    // Estimate readout element (declared early for updates)
    const estimateBar = document.createElement('div');
    estimateBar.className = 'estimate-bar';
    const estimateLabel = document.createElement('span');
    estimateLabel.style.color = '#94a3b8';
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
      const targetW =
        state.maxWidth > 0 ? state.maxWidth : Math.min(metadata.width, 1280);
      const dims = scaleDimensions(metadata.width, metadata.height, targetW);
      const rawEst = estimateGifBytes(
        dims.width,
        dims.height,
        clipDur,
        state.fps,
        state.maxColors
      );
      const capBytes = getEffectiveCapBytes();

      estimateLabel.textContent = `Clip ${clipDur.toFixed(1)}s · ${dims.width}×${dims.height} @ ${state.fps} fps`;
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
    trimLabel.textContent = 'Trim Range (seconds)';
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

    // Helper for chip groups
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

    // FPS chips
    addChipGroup(
      'Frame Rate (FPS)',
      [8, 10, 12, 15, 20, 24].map((v) => ({ label: `${v} fps`, value: v })),
      state.fps,
      (v) => {
        state.fps = v;
      }
    );

    // Max Width chips
    addChipGroup(
      'Resolution (Max Width)',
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

    // Palette + Dither
    const palSec = addChipGroup(
      'Color Palette',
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

    // Target File Size Cap
    const customMbWrap = document.createElement('div');
    customMbWrap.className = 'custom-mb-wrap';
    customMbWrap.style.display = 'none';
    const customMbInput = document.createElement('input');
    customMbInput.type = 'number';
    customMbInput.className = 'input-box';
    customMbInput.min = '1';
    customMbInput.max = '500';
    customMbInput.step = '1';
    customMbInput.value = String(state.customMb);
    customMbInput.style.width = '110px';
    customMbInput.addEventListener('input', () => {
      state.customMb = Math.max(1, Number(customMbInput.value) || 50);
      refreshEstimate();
    });
    const customMbUnit = document.createElement('span');
    customMbUnit.className = 'hint';
    customMbUnit.textContent = 'MB maximum file size';
    customMbWrap.appendChild(customMbInput);
    customMbWrap.appendChild(customMbUnit);

    const capSec = addChipGroup(
      'File Size Limit',
      [
        { label: 'No limit', value: 'none' as const },
        { label: '< 8 MB', value: '8' as const },
        { label: '< 10 MB', value: '10' as const },
        { label: '< 25 MB', value: '25' as const },
        { label: '< 50 MB', value: '50' as const },
        { label: 'Custom', value: 'custom' as const },
      ],
      state.sizeCapMode,
      (v) => {
        state.sizeCapMode = v;
        customMbWrap.style.display = v === 'custom' ? 'flex' : 'none';
      }
    );
    capSec.appendChild(customMbWrap);

    // Filename input
    const fileSec = document.createElement('div');
    fileSec.className = 'section';
    const fileHead = document.createElement('div');
    fileHead.className = 'section-head';
    const fileLbl = document.createElement('label');
    fileLbl.textContent = 'Output Filename';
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

    // Estimate bar
    modal.appendChild(estimateBar);
    refreshEstimate();

    // Footer buttons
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
    convertBtn.textContent = 'Convert & Save GIF';
    convertBtn.addEventListener('click', () => {
      const opts: GifConversionOptions = {
        fps: state.fps,
        maxWidth: state.maxWidth,
        maxColors: state.maxColors,
        dither: state.dither,
        startTimeSec: Math.max(0, state.startSec),
        endTimeSec: Math.max(state.startSec + 0.2, state.endSec),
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
