import { SYSTEM_FONT_FAMILY } from '../shared/theme.js';

const PICKER_HOST_ID = 'extools-eyedropper-host';

interface EyeDropperResult {
  sRGBHex: string;
}

interface EyeDropperConstructor {
  new (): { open(options?: { signal?: AbortSignal }): Promise<EyeDropperResult> };
}

function getEyeDropperCtor(): EyeDropperConstructor | null {
  const ctor = (window as unknown as { EyeDropper?: EyeDropperConstructor }).EyeDropper;
  return typeof ctor === 'function' ? ctor : null;
}

export function hexToRgbString(hex: string): string {
  const clean = hex.replace(/^#/, '');
  if (!/^[0-9a-f]{6}$/i.test(clean)) return '';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgb(${r}, ${g}, ${b})`;
}

const PICKER_STYLES = `
  :host {
    all: initial;
    position: fixed;
    top: 18px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 2147483647;
    font-family: ${SYSTEM_FONT_FAMILY};
    -webkit-font-smoothing: antialiased;
  }

  * {
    box-sizing: border-box;
    font-family: inherit;
    box-shadow: none !important;
  }

  .pill {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 12px 9px 14px;
    background: rgba(0, 0, 0, 0.9);
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 999px;
    color: #ffffff;
    animation: cc-pick-in 0.2s cubic-bezier(0.16, 1, 0.3, 1);
  }

  @keyframes cc-pick-in {
    from { opacity: 0; transform: translateY(-8px) scale(0.97); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }

  .pick-btn {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    border: none;
    background: linear-gradient(135deg, #a3e635 0%, #2dd4bf 100%);
    color: #080a0c;
    font-size: 12px;
    font-weight: 650;
    padding: 5px 12px;
    border-radius: 999px;
    cursor: pointer;
    transition: filter 0.14s ease, transform 0.1s ease;
  }

  .pick-btn:hover {
    filter: brightness(1.06);
  }

  .pick-btn:active {
    transform: scale(0.97);
  }

  .hint {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.85);
    white-space: nowrap;
  }

  .close-btn {
    width: 22px;
    height: 22px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: rgba(255, 255, 255, 0.05);
    color: rgba(255, 255, 255, 0.72);
    font-size: 14px;
    line-height: 1;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .close-btn:hover {
    background: rgba(255, 255, 255, 0.14);
    color: #ffffff;
  }
`;

export class ColorPickerManager {
  private host: HTMLDivElement | null = null;
  private onKeyBound: ((e: KeyboardEvent) => void) | null = null;

  constructor(
    private readonly onPicked: (hex: string, rgb: string) => void,
    private readonly onError: (message: string) => void
  ) {}

  async start(): Promise<void> {
    this.closePrompt();
    const Ctor = getEyeDropperCtor();
    if (!Ctor) {
      this.onError('EyeDropper is not supported on this browser version.');
      return;
    }

    try {
      const picker = new Ctor();
      const result = await picker.open();
      this.handleResult(result.sRGBHex);
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'AbortError') {
        return; // User pressed Escape cleanly
      }
      // Chrome requires transient user activation for EyeDropper.open();
      // show a minimal 1-click pill to capture a clean user gesture.
      this.showGesturePill(Ctor);
    }
  }

  private handleResult(rawHex: string): void {
    const hex = rawHex.trim().toLowerCase();
    const rgb = hexToRgbString(hex);
    this.onPicked(hex, rgb);
  }

  private showGesturePill(Ctor: EyeDropperConstructor): void {
    this.closePrompt();

    const host = document.createElement('div');
    host.id = PICKER_HOST_ID;
    const shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = PICKER_STYLES;
    shadow.appendChild(style);

    const pill = document.createElement('div');
    pill.className = 'pill';

    const hint = document.createElement('span');
    hint.className = 'hint';
    hint.textContent = 'Ready to sample a color';

    const pickBtn = document.createElement('button');
    pickBtn.type = 'button';
    pickBtn.className = 'pick-btn';
    pickBtn.textContent = 'Open eyedropper';
    pickBtn.addEventListener('click', () => {
      this.closePrompt();
      const picker = new Ctor();
      void picker
        .open()
        .then((res) => this.handleResult(res.sRGBHex))
        .catch((err) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          this.onError('Could not open eyedropper on this page.');
        });
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'close-btn';
    closeBtn.textContent = '×';
    closeBtn.title = 'Cancel';
    closeBtn.addEventListener('click', () => this.closePrompt());

    pill.appendChild(hint);
    pill.appendChild(pickBtn);
    pill.appendChild(closeBtn);
    shadow.appendChild(pill);

    (document.documentElement || document.body).appendChild(host);
    this.host = host;

    this.onKeyBound = (e: KeyboardEvent) => {
      if (e.key === 'Escape') this.closePrompt();
    };
    window.addEventListener('keydown', this.onKeyBound, true);
  }

  closePrompt(): void {
    if (this.onKeyBound) {
      window.removeEventListener('keydown', this.onKeyBound, true);
      this.onKeyBound = null;
    }
    if (this.host) {
      this.host.remove();
      this.host = null;
    }
    const existing = document.getElementById(PICKER_HOST_ID);
    if (existing) existing.remove();
  }
}
