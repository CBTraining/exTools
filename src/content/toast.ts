import type { JobProgressUpdate } from '../shared/types.js';
import { SYSTEM_FONT_FAMILY } from '../shared/theme.js';

const HOST_ID = 'extools-toast-host';

const TOAST_STYLES = `
  :host {
    all: initial;
    position: fixed;
    right: 20px;
    bottom: 20px;
    z-index: 2147483647;
    font-family: ${SYSTEM_FONT_FAMILY};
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
    background: rgba(0, 0, 0, 0.9);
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
    color: rgba(255, 255, 255, 0.72);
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

const SVG_NS = 'http://www.w3.org/2000/svg';

function createGradientSvg(kind: 'spinner' | 'done' | 'error' | 'cancelled'): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('fill', 'none');

  const defs = document.createElementNS(SVG_NS, 'defs');
  const grad = document.createElementNS(SVG_NS, 'linearGradient');
  const gradId = `cc-tg-${kind}`;
  grad.setAttribute('id', gradId);
  grad.setAttribute('x1', '0%');
  grad.setAttribute('y1', '0%');
  grad.setAttribute('x2', '100%');
  grad.setAttribute('y2', '100%');

  const s1 = document.createElementNS(SVG_NS, 'stop');
  s1.setAttribute('offset', '0%');
  s1.setAttribute('stop-color', kind === 'error' ? '#f87171' : '#a3e635');
  const s2 = document.createElementNS(SVG_NS, 'stop');
  s2.setAttribute('offset', '100%');
  s2.setAttribute('stop-color', kind === 'error' ? '#fb7185' : '#2dd4bf');
  grad.appendChild(s1);
  grad.appendChild(s2);
  defs.appendChild(grad);
  svg.appendChild(defs);

  if (kind === 'spinner') {
    svg.setAttribute('class', 'spinner-svg');
    const bg = document.createElementNS(SVG_NS, 'circle');
    bg.setAttribute('cx', '10');
    bg.setAttribute('cy', '10');
    bg.setAttribute('r', '7');
    bg.setAttribute('stroke', 'rgba(255,255,255,0.16)');
    bg.setAttribute('stroke-width', '2');
    svg.appendChild(bg);

    const arc = document.createElementNS(SVG_NS, 'path');
    arc.setAttribute('d', 'M10 3a7 7 0 0 1 7 7');
    arc.setAttribute('stroke', `url(#${gradId})`);
    arc.setAttribute('stroke-width', '2.2');
    arc.setAttribute('stroke-linecap', 'round');
    svg.appendChild(arc);
  } else if (kind === 'done') {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('class', 'check-path');
    path.setAttribute('d', 'M4.5 10.5L8.2 14.2L15.5 6.5');
    path.setAttribute('stroke', `url(#${gradId})`);
    path.setAttribute('stroke-width', '2.2');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
  } else if (kind === 'error') {
    const line = document.createElementNS(SVG_NS, 'path');
    line.setAttribute('d', 'M10 5.5v5.5M10 14.2v.4');
    line.setAttribute('stroke', `url(#${gradId})`);
    line.setAttribute('stroke-width', '2.2');
    line.setAttribute('stroke-linecap', 'round');
    svg.appendChild(line);
  } else {
    const cross = document.createElementNS(SVG_NS, 'path');
    cross.setAttribute('d', 'M6.5 6.5l7 7M13.5 6.5l-7 7');
    cross.setAttribute('stroke', 'rgba(255,255,255,0.65)');
    cross.setAttribute('stroke-width', '2');
    cross.setAttribute('stroke-linecap', 'round');
    svg.appendChild(cross);
  }

  return svg;
}

export class ToastManager {
  private shadowRoot: ShadowRoot | null = null;
  private stackEl: HTMLDivElement | null = null;
  private readonly toastEls = new Map<string, HTMLDivElement>();
  private readonly dismissTimers = new Map<string, number>();
  private readonly removeTimers = new Map<string, number>();

  constructor(private readonly onCancelJob: (jobId: string) => void) {}

  private ensureHost(): HTMLDivElement {
    if (this.stackEl && document.getElementById(HOST_ID)) {
      return this.stackEl;
    }

    const existing = document.getElementById(HOST_ID);
    if (existing) existing.remove();

    const host = document.createElement('div');
    host.id = HOST_ID;
    const shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = TOAST_STYLES;
    shadow.appendChild(style);

    const stack = document.createElement('div');
    stack.className = 'stack';
    shadow.appendChild(stack);

    (document.documentElement || document.body).appendChild(host);
    this.shadowRoot = shadow;
    this.stackEl = stack;
    return stack;
  }

  update(update: JobProgressUpdate): void {
    const stack = this.ensureHost();

    let toast = this.toastEls.get(update.jobId);
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'toast';
      toast.dataset.jobId = update.jobId;
      stack.appendChild(toast);
      this.toastEls.set(update.jobId, toast);
    }

    const existingTimer = this.dismissTimers.get(update.jobId);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      this.dismissTimers.delete(update.jobId);
    }

    const isDone = update.phase === 'done';
    const isError = update.phase === 'error';
    const isCancelled = update.phase === 'cancelled';
    const isTerminal = isDone || isError || isCancelled;

    toast.classList.remove('closing');
    toast.textContent = '';

    const header = document.createElement('div');
    header.className = 'header';

    const iconWrap = document.createElement('div');
    iconWrap.className = 'icon-wrap';
    if (update.accentColor && /^#[0-9a-f]{6}$/i.test(update.accentColor)) {
      const swatch = document.createElement('div');
      swatch.style.width = '14px';
      swatch.style.height = '14px';
      swatch.style.borderRadius = '4px';
      swatch.style.background = update.accentColor;
      swatch.style.border = '1px solid rgba(255,255,255,0.35)';
      iconWrap.appendChild(swatch);
    } else {
      iconWrap.appendChild(
        createGradientSvg(
          isDone ? 'done' : isError ? 'error' : isCancelled ? 'cancelled' : 'spinner'
        )
      );
    }
    header.appendChild(iconWrap);

    const titleWrap = document.createElement('div');
    titleWrap.className = 'title-wrap';

    const brand = document.createElement('div');
    brand.className = 'brand';
    brand.textContent = `exTools · ${update.category || 'gif'}`;
    titleWrap.appendChild(brand);

    const label = document.createElement('div');
    label.className = 'label';
    label.textContent = update.label;
    label.title = update.label;
    titleWrap.appendChild(label);

    header.appendChild(titleWrap);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'action-btn';
    if (isTerminal) {
      btn.textContent = 'Close';
      btn.addEventListener('click', () => this.dismiss(update.jobId));
    } else {
      btn.textContent = 'Cancel';
      btn.addEventListener('click', () => this.onCancelJob(update.jobId));
    }
    header.appendChild(btn);

    toast.appendChild(header);

    const detailText = update.error || update.detail;
    if (detailText) {
      const detail = document.createElement('div');
      detail.className = `detail ${isError ? 'error-text' : ''}`;
      detail.textContent = detailText;
      toast.appendChild(detail);
    }

    const hideProgressForInstantUtility =
      isDone &&
      update.category &&
      (update.category === 'link' || update.category === 'color' || update.category === 'frame');

    if (!isError && !isCancelled && !hideProgressForInstantUtility) {
      const progressRow = document.createElement('div');
      progressRow.className = 'progress-row';

      const track = document.createElement('div');
      track.className = 'track';

      const fill = document.createElement('div');
      fill.className = `fill ${isDone ? 'done' : ''}`;
      const clamped = Math.max(0, Math.min(100, Math.round(update.percent)));
      fill.style.width = `${clamped}%`;
      track.appendChild(fill);

      const pct = document.createElement('div');
      pct.className = 'pct';
      pct.textContent = `${clamped}%`;

      progressRow.appendChild(track);
      progressRow.appendChild(pct);
      toast.appendChild(progressRow);
    }

    if (isTerminal) {
      const timeoutMs = isError ? 8500 : isDone ? 5000 : 2200;
      const timer = window.setTimeout(() => this.dismiss(update.jobId), timeoutMs);
      this.dismissTimers.set(update.jobId, timer);
    }
  }

  dismiss(jobId: string): void {
    const timer = this.dismissTimers.get(jobId);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      this.dismissTimers.delete(jobId);
    }
    const existingRemove = this.removeTimers.get(jobId);
    if (existingRemove !== undefined) {
      window.clearTimeout(existingRemove);
      this.removeTimers.delete(jobId);
    }
    const toast = this.toastEls.get(jobId);
    if (toast) {
      toast.classList.add('closing');
      const removeTimer = window.setTimeout(() => {
        this.removeTimers.delete(jobId);
        toast.remove();
        this.toastEls.delete(jobId);
        if (this.toastEls.size === 0 && this.shadowRoot) {
          const host = document.getElementById(HOST_ID);
          if (host) host.remove();
          this.shadowRoot = null;
          this.stackEl = null;
        }
      }, 190);
      this.removeTimers.set(jobId, removeTimer);
    }
  }

  dismissAll(): void {
    for (const timer of this.dismissTimers.values()) {
      window.clearTimeout(timer);
    }
    this.dismissTimers.clear();
    for (const timer of this.removeTimers.values()) {
      window.clearTimeout(timer);
    }
    this.removeTimers.clear();
    this.toastEls.clear();
    const host = document.getElementById(HOST_ID);
    if (host) host.remove();
    this.shadowRoot = null;
    this.stackEl = null;
  }
}
