import { SYSTEM_FONT_FAMILY } from '../shared/theme.js';

const PROMPT_HOST_ID = 'extools-quick-video-prompt-host';
const SVG_NS = 'http://www.w3.org/2000/svg';

const PROMPT_STYLES = `
  :host {
    all: initial;
    position: fixed;
    inset: 0;
    z-index: 2147483647;
    font-family: ${SYSTEM_FONT_FAMILY};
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
    position: fixed;
    width: 288px;
    background: rgba(0, 0, 0, 0.9);
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
    color: #ffffff;
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 14px;
    overflow: hidden;
    animation: extools-qv-in 0.16s cubic-bezier(0.16, 1, 0.3, 1);
    transition: opacity 0.14s ease, transform 0.14s ease;
  }

  .card.closing {
    opacity: 0;
    transform: translateY(4px) scale(0.97);
    pointer-events: none;
  }

  @keyframes extools-qv-in {
    from {
      opacity: 0;
      transform: translateY(-4px) scale(0.97);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 9px 10px 8px 12px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }

  .title-wrap {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
  }

  .title-wrap svg {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    display: block;
  }

  .title-text {
    font-size: 12px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: #ffffff;
    white-space: nowrap;
  }

  .meta-pill {
    font-size: 10.5px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    padding: 1px 6px;
    border-radius: 999px;
    background: rgba(45, 212, 191, 0.1);
    border: 1px solid rgba(45, 212, 191, 0.25);
    color: #2dd4bf;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .close-btn {
    width: 22px;
    height: 22px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.1);
    background: rgba(255, 255, 255, 0.04);
    color: rgba(255, 255, 255, 0.72);
    font-size: 14px;
    line-height: 1;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
  }

  .close-btn:hover {
    background: rgba(255, 255, 255, 0.12);
    border-color: rgba(163, 230, 53, 0.4);
    color: #ffffff;
  }

  .actions {
    padding: 7px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .option-btn {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 10px;
    border-radius: 10px;
    border: 1px solid rgba(255, 255, 255, 0.09);
    background: rgba(255, 255, 255, 0.04);
    color: #ffffff;
    text-align: left;
    cursor: pointer;
    transition: background 0.14s ease, border-color 0.14s ease, transform 0.1s ease;
  }

  .option-btn:hover,
  .option-btn:focus-visible {
    outline: none;
    background: rgba(255, 255, 255, 0.1);
    border-color: rgba(45, 212, 191, 0.5);
  }

  .option-btn:active {
    transform: scale(0.985);
  }

  .option-icon {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.1);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .option-icon svg {
    width: 15px;
    height: 15px;
    display: block;
  }

  .option-text {
    min-width: 0;
    flex: 1;
  }

  .option-title {
    font-size: 12.5px;
    font-weight: 600;
    color: #ffffff;
    line-height: 1.25;
  }

  .option-sub {
    margin-top: 2px;
    font-size: 11px;
    color: rgba(255, 255, 255, 0.58);
    line-height: 1.25;
  }

  .accent-line {
    height: 2px;
    width: 100%;
    background: linear-gradient(90deg, #a3e635 0%, #2dd4bf 52%, #a855f7 100%);
  }

  @media (prefers-reduced-motion: reduce) {
    * {
      animation: none !important;
      transition: none !important;
    }
  }
`;

export interface QuickVideoPromptInfo {
  width: number;
  height: number;
  duration: number;
  sizeCapMb: number;
}

function createIconSvg(kind: 'play' | 'download' | 'compress'): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('fill', 'none');

  const defs = document.createElementNS(SVG_NS, 'defs');
  const grad = document.createElementNS(SVG_NS, 'linearGradient');
  const gradId = `extools-qv-grad-${kind}`;
  grad.setAttribute('id', gradId);
  grad.setAttribute('x1', '0%');
  grad.setAttribute('y1', '0%');
  grad.setAttribute('x2', '100%');
  grad.setAttribute('y2', '100%');

  const s1 = document.createElementNS(SVG_NS, 'stop');
  s1.setAttribute('offset', '0%');
  s1.setAttribute('stop-color', '#a3e635');
  const s2 = document.createElementNS(SVG_NS, 'stop');
  s2.setAttribute('offset', '100%');
  s2.setAttribute('stop-color', kind === 'compress' ? '#a855f7' : '#2dd4bf');
  grad.appendChild(s1);
  grad.appendChild(s2);
  defs.appendChild(grad);
  svg.appendChild(defs);

  if (kind === 'play') {
    const play = document.createElementNS(SVG_NS, 'path');
    play.setAttribute('d', 'M6.2 4.6L15.4 10L6.2 15.4V4.6Z');
    play.setAttribute('fill', `url(#${gradId})`);
    svg.appendChild(play);
  } else if (kind === 'download') {
    const arrow = document.createElementNS(SVG_NS, 'path');
    arrow.setAttribute('d', 'M10 3.5V12.2M10 12.2L6.6 8.8M10 12.2L13.4 8.8');
    arrow.setAttribute('stroke', `url(#${gradId})`);
    arrow.setAttribute('stroke-width', '1.8');
    arrow.setAttribute('stroke-linecap', 'round');
    arrow.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(arrow);

    const tray = document.createElementNS(SVG_NS, 'path');
    tray.setAttribute(
      'd',
      'M4 13.8V15.2C4 16 4.6 16.5 5.4 16.5H14.6C15.4 16.5 16 16 16 15.2V13.8'
    );
    tray.setAttribute('stroke', `url(#${gradId})`);
    tray.setAttribute('stroke-width', '1.8');
    tray.setAttribute('stroke-linecap', 'round');
    svg.appendChild(tray);
  } else {
    const p1 = document.createElementNS(SVG_NS, 'path');
    p1.setAttribute('d', 'M4.5 5.5L8.5 9.5M8.5 9.5H5.5M8.5 9.5V6.5');
    p1.setAttribute('stroke', `url(#${gradId})`);
    p1.setAttribute('stroke-width', '1.7');
    p1.setAttribute('stroke-linecap', 'round');
    p1.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(p1);

    const p2 = document.createElementNS(SVG_NS, 'path');
    p2.setAttribute('d', 'M15.5 14.5L11.5 10.5M11.5 10.5H14.5M11.5 10.5V13.5');
    p2.setAttribute('stroke', `url(#${gradId})`);
    p2.setAttribute('stroke-width', '1.7');
    p2.setAttribute('stroke-linecap', 'round');
    p2.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(p2);
  }

  return svg;
}

/**
 * Compact anchored popover shown when the user holds Ctrl and right-clicks a video.
 * Offers instant selection between "Download as gif" and "Download as gif (compressed to 50mb)".
 */
export class QuickVideoPrompt {
  private host: HTMLDivElement | null = null;
  private cardEl: HTMLDivElement | null = null;
  private closeTimer: number | null = null;
  private onOutsidePointerBound: ((e: Event) => void) | null = null;
  private onKeyDownBound: ((e: KeyboardEvent) => void) | null = null;
  private onDismissEventBound: (() => void) | null = null;

  open(
    clientX: number,
    clientY: number,
    info: QuickVideoPromptInfo,
    onSelect: (mode: 'standard' | 'capped') => void
  ): void {
    this.removeImmediate();

    const capMb = Math.max(1, Math.min(500, Math.round(info.sizeCapMb || 50)));
    const host = document.createElement('div');
    host.id = PROMPT_HOST_ID;
    const shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = PROMPT_STYLES;
    shadow.appendChild(style);

    const card = document.createElement('div');
    card.className = 'card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'Download video as gif');

    // Clamp cleanly inside the viewport
    const cardW = 288;
    const estH = 178;
    const pad = 12;
    const left = Math.max(
      pad,
      Math.min(window.innerWidth - cardW - pad, clientX + 6)
    );
    const top = Math.max(
      pad,
      Math.min(window.innerHeight - estH - pad, clientY + 6)
    );
    card.style.left = `${Math.round(left)}px`;
    card.style.top = `${Math.round(top)}px`;

    // Header
    const header = document.createElement('div');
    header.className = 'header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'title-wrap';
    titleWrap.appendChild(createIconSvg('play'));

    const titleText = document.createElement('span');
    titleText.className = 'title-text';
    titleText.textContent = 'Video to gif';
    titleWrap.appendChild(titleText);

    if (info.width > 0 && info.height > 0) {
      const meta = document.createElement('span');
      meta.className = 'meta-pill';
      const durPart = info.duration > 0 ? ` · ${info.duration.toFixed(1)}s` : '';
      meta.textContent = `${info.width}×${info.height}${durPart}`;
      titleWrap.appendChild(meta);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'close-btn';
    closeBtn.title = 'Close';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => this.close());

    header.appendChild(titleWrap);
    header.appendChild(closeBtn);
    card.appendChild(header);

    // Actions
    const actions = document.createElement('div');
    actions.className = 'actions';

    const choose = (mode: 'standard' | 'capped') => {
      this.removeImmediate();
      onSelect(mode);
    };

    const makeOption = (
      mode: 'standard' | 'capped',
      icon: 'download' | 'compress',
      title: string,
      subtitle: string
    ): HTMLButtonElement => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option-btn';
      btn.dataset.mode = mode;

      const iconWrap = document.createElement('div');
      iconWrap.className = 'option-icon';
      iconWrap.appendChild(createIconSvg(icon));

      const textWrap = document.createElement('div');
      textWrap.className = 'option-text';

      const t = document.createElement('div');
      t.className = 'option-title';
      t.textContent = title;

      const s = document.createElement('div');
      s.className = 'option-sub';
      s.textContent = subtitle;

      textWrap.appendChild(t);
      textWrap.appendChild(s);
      btn.appendChild(iconWrap);
      btn.appendChild(textWrap);
      btn.addEventListener('click', () => choose(mode));
      return btn;
    };

    const standardBtn = makeOption(
      'standard',
      'download',
      'Download as gif',
      'Instant conversion with your default settings'
    );
    const cappedBtn = makeOption(
      'capped',
      'compress',
      `Download as gif (compressed to ${capMb}mb)`,
      `Auto-optimizes size to stay under ${capMb}mb`
    );

    actions.appendChild(standardBtn);
    actions.appendChild(cappedBtn);
    card.appendChild(actions);

    const hairline = document.createElement('div');
    hairline.className = 'accent-line';
    card.appendChild(hairline);

    shadow.appendChild(card);
    (document.documentElement || document.body).appendChild(host);
    this.host = host;
    this.cardEl = card;

    // Fine-tune bottom clamp using actual rendered height
    const rect = card.getBoundingClientRect();
    if (rect.bottom > window.innerHeight - pad) {
      card.style.top = `${Math.max(pad, Math.round(window.innerHeight - rect.height - pad))}px`;
    }
    if (rect.right > window.innerWidth - pad) {
      card.style.left = `${Math.max(pad, Math.round(window.innerWidth - rect.width - pad))}px`;
    }

    this.onOutsidePointerBound = (e: Event) => {
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      if (path.includes(host)) return;
      this.close();
    };
    this.onKeyDownBound = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
      } else if (e.key === '1') {
        e.preventDefault();
        choose('standard');
      } else if (e.key === '2') {
        e.preventDefault();
        choose('capped');
      }
    };
    this.onDismissEventBound = () => this.close();

    window.addEventListener('pointerdown', this.onOutsidePointerBound, true);
    window.addEventListener('keydown', this.onKeyDownBound, true);
    window.addEventListener('blur', this.onDismissEventBound);
    window.addEventListener('resize', this.onDismissEventBound, { passive: true });
    window.addEventListener('scroll', this.onDismissEventBound, { capture: true, passive: true });
  }

  close(): void {
    this.detachListeners();
    if (!this.host) return;
    if (this.closeTimer !== null) {
      window.clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    const card = this.cardEl;
    if (card) {
      card.classList.add('closing');
      this.closeTimer = window.setTimeout(() => this.removeImmediate(), 150);
    } else {
      this.removeImmediate();
    }
  }

  dispose(): void {
    this.removeImmediate();
  }

  private detachListeners(): void {
    if (this.onOutsidePointerBound) {
      window.removeEventListener('pointerdown', this.onOutsidePointerBound, true);
      this.onOutsidePointerBound = null;
    }
    if (this.onKeyDownBound) {
      window.removeEventListener('keydown', this.onKeyDownBound, true);
      this.onKeyDownBound = null;
    }
    if (this.onDismissEventBound) {
      window.removeEventListener('blur', this.onDismissEventBound);
      window.removeEventListener('resize', this.onDismissEventBound);
      window.removeEventListener('scroll', this.onDismissEventBound, true);
      this.onDismissEventBound = null;
    }
  }

  private removeImmediate(): void {
    this.detachListeners();
    if (this.closeTimer !== null) {
      window.clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    if (this.host) {
      this.host.remove();
      this.host = null;
    }
    this.cardEl = null;
    const existing = document.getElementById(PROMPT_HOST_ID);
    if (existing) existing.remove();
  }
}
