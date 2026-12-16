import type { JobProgressUpdate } from '../shared/types.js';

const HOST_ID = 'contextcraft-toast-host';

const TOAST_STYLES = `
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

export class ToastManager {
  private shadowRoot: ShadowRoot | null = null;
  private stackEl: HTMLDivElement | null = null;
  private readonly toastEls = new Map<string, HTMLDivElement>();
  private readonly dismissTimers = new Map<string, number>();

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

    toast.textContent = '';

    const header = document.createElement('div');
    header.className = 'header';

    const badge = document.createElement('div');
    badge.className = `badge ${isDone ? 'done' : isError ? 'error' : isCancelled ? 'cancelled' : ''}`;
    if (isDone) {
      badge.textContent = '✓';
    } else if (isError) {
      badge.textContent = '!';
    } else if (isCancelled) {
      badge.textContent = '×';
    } else {
      const spinner = document.createElement('div');
      spinner.className = 'spinner';
      badge.appendChild(spinner);
    }
    header.appendChild(badge);

    const titleWrap = document.createElement('div');
    titleWrap.className = 'title-wrap';

    const brand = document.createElement('div');
    brand.className = 'brand';
    brand.textContent = 'ContextCraft · GIF';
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

    if (!isError && !isCancelled) {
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
      const timeoutMs = isError ? 9000 : isDone ? 5500 : 2500;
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
}
