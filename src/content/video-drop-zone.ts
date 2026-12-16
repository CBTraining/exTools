import { MAX_FETCH_VIDEO_BYTES } from '../shared/security.js';
import { ensureQuicksandLoaded, EXTOOLS_FONT_FAMILY } from './font-loader.js';

const DROP_HOST_ID = 'extools-video-drop-host';
const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|ogv|ogg|mkv|avi)$/i;

const DROP_STYLES = `
  :host {
    all: initial;
    position: fixed;
    left: 50%;
    bottom: 26px;
    transform: translateX(-50%);
    z-index: 2147483647;
    font-family: ${EXTOOLS_FONT_FAMILY};
    -webkit-font-smoothing: antialiased;
    pointer-events: none;
  }

  * {
    box-sizing: border-box;
    font-family: inherit;
    box-shadow: none !important;
  }

  .zone {
    pointer-events: auto;
    width: 316px;
    background: rgba(0, 0, 0, 0.9);
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
    color: #ffffff;
    border: 1.5px dashed rgba(255, 255, 255, 0.24);
    border-radius: 15px;
    overflow: hidden;
    animation: cc-drop-in 0.22s cubic-bezier(0.16, 1, 0.3, 1);
    transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.16s ease, opacity 0.18s ease;
  }

  .zone.over {
    border-style: solid;
    border-color: #2dd4bf;
    transform: scale(1.03);
  }

  .zone.closing {
    opacity: 0;
    transform: translateY(10px) scale(0.97);
    pointer-events: none;
  }

  @keyframes cc-drop-in {
    from {
      opacity: 0;
      transform: translateY(14px) scale(0.96);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  .inner {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 14px 16px;
  }

  .icon-box {
    width: 36px;
    height: 36px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.12);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    transition: border-color 0.16s ease, transform 0.18s ease;
  }

  .zone.over .icon-box {
    border-color: rgba(163, 230, 53, 0.55);
    transform: scale(1.06);
  }

  .icon-box svg {
    width: 18px;
    height: 18px;
    display: block;
  }

  .text-col {
    flex: 1;
    min-width: 0;
  }

  .title {
    font-size: 13px;
    font-weight: 600;
    color: #ffffff;
    letter-spacing: -0.01em;
  }

  .subtitle {
    margin-top: 2px;
    font-size: 11px;
    color: rgba(255, 255, 255, 0.62);
  }

  .accent-line {
    height: 2px;
    width: 100%;
    background: linear-gradient(90deg, #a3e635 0%, #2dd4bf 52%, #a855f7 100%);
  }

  @media (prefers-reduced-motion: reduce) {
    .zone,
    .icon-box {
      animation: none !important;
      transition: none !important;
    }
  }
`;

const SVG_NS = 'http://www.w3.org/2000/svg';

function createDropVideoIconSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('fill', 'none');

  const defs = document.createElementNS(SVG_NS, 'defs');
  const grad = document.createElementNS(SVG_NS, 'linearGradient');
  grad.setAttribute('id', 'cc-drop-grad');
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

  const arrow = document.createElementNS(SVG_NS, 'path');
  arrow.setAttribute('d', 'M10 3.5V12.2M10 12.2L6.6 8.8M10 12.2L13.4 8.8');
  arrow.setAttribute('stroke', 'url(#cc-drop-grad)');
  arrow.setAttribute('stroke-width', '1.8');
  arrow.setAttribute('stroke-linecap', 'round');
  arrow.setAttribute('stroke-linejoin', 'round');
  svg.appendChild(arrow);

  const tray = document.createElementNS(SVG_NS, 'path');
  tray.setAttribute('d', 'M4 13.8V15.2C4 16 4.6 16.5 5.4 16.5H14.6C15.4 16.5 16 16 16 15.2V13.8');
  tray.setAttribute('stroke', 'url(#cc-drop-grad)');
  tray.setAttribute('stroke-width', '1.8');
  tray.setAttribute('stroke-linecap', 'round');
  svg.appendChild(tray);

  return svg;
}

/**
 * Checks whether an active DragEvent carries an external OS video file (or unknown-MIME
 * OS file such as .mp4/.mov/.mkv on Windows/macOS where Chrome leaves `item.type` blank
 * until `drop`). Ignores internal page drags and known non-video MIME types.
 */
export function isDraggingVideoFile(
  event: DragEvent,
  isInternalDrag = false
): boolean {
  if (isInternalDrag) return false;

  const dt = event.dataTransfer;
  if (!dt) return false;

  const hasFilesType =
    dt.types && Array.from(dt.types).includes('Files');
  if (!hasFilesType) return false;

  const items = dt.items;
  if (items && items.length > 0) {
    let sawFileItem = false;
    let sawVideoOrUnknown = false;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind !== 'file') continue;
      sawFileItem = true;
      if (!item.type || item.type.startsWith('video/')) {
        sawVideoOrUnknown = true;
      }
    }
    if (sawFileItem) {
      return sawVideoOrUnknown;
    }
  }

  // Some OS/browser combinations set `types: ['Files']` with empty `items` during dragenter
  return true;
}

/**
 * Extracts the first valid video File from a drop event (by MIME or filename extension).
 */
export function extractDroppedVideoFile(event: DragEvent): File | null {
  const files = event.dataTransfer?.files;
  if (!files || files.length === 0) return null;
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    if (
      file.size > 0 &&
      file.size <= MAX_FETCH_VIDEO_BYTES &&
      (file.type.startsWith('video/') || VIDEO_EXT_RE.test(file.name))
    ) {
      return file;
    }
  }
  return null;
}

export class VideoDropZoneManager {
  private host: HTMLDivElement | null = null;
  private zoneEl: HTMLDivElement | null = null;
  private titleEl: HTMLDivElement | null = null;
  private watchdogTimer: number | null = null;
  private closing = false;

  constructor(
    private readonly onVideoDropped: (file: File) => void,
    private readonly onUnsupportedFile?: (filename: string) => void
  ) {}

  show(): void {
    this.resetWatchdog();
    if (this.host && document.getElementById(DROP_HOST_ID) && !this.closing) {
      return;
    }

    this.removeImmediate();
    ensureQuicksandLoaded();

    const host = document.createElement('div');
    host.id = DROP_HOST_ID;
    const shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = DROP_STYLES;
    shadow.appendChild(style);

    const zone = document.createElement('div');
    zone.className = 'zone';

    const inner = document.createElement('div');
    inner.className = 'inner';

    const iconBox = document.createElement('div');
    iconBox.className = 'icon-box';
    iconBox.appendChild(createDropVideoIconSvg());
    inner.appendChild(iconBox);

    const textCol = document.createElement('div');
    textCol.className = 'text-col';

    const title = document.createElement('div');
    title.className = 'title';
    title.textContent = 'Drop video to convert to gif';

    const subtitle = document.createElement('div');
    subtitle.className = 'subtitle';
    subtitle.textContent = 'mp4, mov, webm · original size · under 50mb';

    textCol.appendChild(title);
    textCol.appendChild(subtitle);
    inner.appendChild(textCol);
    zone.appendChild(inner);

    const accent = document.createElement('div');
    accent.className = 'accent-line';
    zone.appendChild(accent);

    let zoneDepth = 0;

    zone.addEventListener('dragenter', (e) => {
      e.preventDefault();
      e.stopPropagation();
      zoneDepth++;
      zone.classList.add('over');
      title.textContent = 'Release to convert to gif';
      this.resetWatchdog();
    });

    zone.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
      zone.classList.add('over');
      this.resetWatchdog();
    });

    zone.addEventListener('dragleave', (e) => {
      e.stopPropagation();
      zoneDepth = Math.max(0, zoneDepth - 1);
      if (zoneDepth === 0) {
        zone.classList.remove('over');
        title.textContent = 'Drop video to convert to gif';
      }
    });

    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      zoneDepth = 0;
      const file = extractDroppedVideoFile(e);
      const firstDropped = e.dataTransfer?.files?.[0];
      this.hide();
      if (file) {
        this.onVideoDropped(file);
      } else if (firstDropped && this.onUnsupportedFile) {
        this.onUnsupportedFile(firstDropped.name || 'file');
      }
    });

    shadow.appendChild(zone);
    (document.documentElement || document.body).appendChild(host);
    this.host = host;
    this.zoneEl = zone;
    this.titleEl = title;
    this.closing = false;
  }

  refreshActivity(): void {
    if (this.host && !this.closing) {
      this.resetWatchdog();
    }
  }

  hide(): void {
    this.clearWatchdog();
    if (!this.host || this.closing) return;
    this.closing = true;
    const zone = this.zoneEl;
    if (zone) {
      zone.classList.remove('over');
      zone.classList.add('closing');
      if (this.titleEl) {
        this.titleEl.textContent = 'Drop video to convert to gif';
      }
      window.setTimeout(() => this.removeImmediate(), 190);
    } else {
      this.removeImmediate();
    }
  }

  private resetWatchdog(): void {
    this.clearWatchdog();
    // Smoothly hide shortly after dragover stops (e.g., user dragged file back out of Chrome)
    this.watchdogTimer = window.setTimeout(() => {
      this.hide();
    }, 450);
  }

  private clearWatchdog(): void {
    if (this.watchdogTimer !== null) {
      window.clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  private removeImmediate(): void {
    this.clearWatchdog();
    this.closing = false;
    this.zoneEl = null;
    this.titleEl = null;
    if (this.host) {
      this.host.remove();
      this.host = null;
    }
    const existing = document.getElementById(DROP_HOST_ID);
    if (existing) existing.remove();
  }
}
