import { MAX_FETCH_IMAGE_BYTES, MAX_FETCH_VIDEO_BYTES } from '../shared/security.js';
import { SYSTEM_FONT_FAMILY } from '../shared/theme.js';

const DROP_HOST_ID = 'extools-video-drop-host';
const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|ogv|ogg|mkv|avi)$/i;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|avif|gif|bmp|svg)$/i;

export type DraggedMediaKind = 'video' | 'image' | 'unknown';

const DROP_STYLES = `
  :host {
    all: initial;
    position: fixed;
    left: 50%;
    bottom: 26px;
    transform: translateX(-50%);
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

  .tray {
    pointer-events: auto;
    display: flex;
    align-items: stretch;
    gap: 10px;
    animation: cc-drop-in 0.22s cubic-bezier(0.16, 1, 0.3, 1);
    transition: opacity 0.18s ease, transform 0.18s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .tray.closing {
    opacity: 0;
    transform: translateY(10px) scale(0.97);
    pointer-events: none;
  }

  .zone {
    pointer-events: auto;
    min-width: 240px;
    max-width: 316px;
    background: rgba(0, 0, 0, 0.9);
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
    color: #ffffff;
    border: 1.5px dashed rgba(255, 255, 255, 0.24);
    border-radius: 15px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    transition: transform 0.16s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.16s ease;
  }

  .zone.single {
    width: 320px;
  }

  .zone.over {
    border-style: solid;
    border-color: #2dd4bf;
    transform: scale(1.03);
  }

  .zone.over.compress {
    border-color: #a855f7;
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
    gap: 11px;
    padding: 13px 15px;
  }

  .icon-box {
    width: 34px;
    height: 34px;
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
    width: 17px;
    height: 17px;
    display: block;
  }

  .text-col {
    flex: 1;
    min-width: 0;
  }

  .title {
    font-size: 12.5px;
    font-weight: 600;
    color: #ffffff;
    letter-spacing: -0.01em;
    white-space: nowrap;
  }

  .subtitle {
    margin-top: 2px;
    font-size: 11px;
    color: rgba(255, 255, 255, 0.62);
    white-space: nowrap;
  }

  .accent-line {
    height: 2px;
    width: 100%;
    background: linear-gradient(90deg, #a3e635 0%, #2dd4bf 52%, #a855f7 100%);
  }

  @media (prefers-reduced-motion: reduce) {
    .tray,
    .zone,
    .icon-box {
      animation: none !important;
      transition: none !important;
    }
  }
`;

const SVG_NS = 'http://www.w3.org/2000/svg';

function createDropIconSvg(kind: 'arrow' | 'compress'): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('fill', 'none');

  const defs = document.createElementNS(SVG_NS, 'defs');
  const grad = document.createElementNS(SVG_NS, 'linearGradient');
  const gradId = `cc-drop-grad-${kind}`;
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

  if (kind === 'compress') {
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
  } else {
    const arrow = document.createElementNS(SVG_NS, 'path');
    arrow.setAttribute('d', 'M10 3.5V12.2M10 12.2L6.6 8.8M10 12.2L13.4 8.8');
    arrow.setAttribute('stroke', `url(#${gradId})`);
    arrow.setAttribute('stroke-width', '1.8');
    arrow.setAttribute('stroke-linecap', 'round');
    arrow.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(arrow);

    const tray = document.createElementNS(SVG_NS, 'path');
    tray.setAttribute('d', 'M4 13.8V15.2C4 16 4.6 16.5 5.4 16.5H14.6C15.4 16.5 16 16 16 15.2V13.8');
    tray.setAttribute('stroke', `url(#${gradId})`);
    tray.setAttribute('stroke-width', '1.8');
    tray.setAttribute('stroke-linecap', 'round');
    svg.appendChild(tray);
  }

  return svg;
}

/**
 * Classifies an active external OS file drag as 'video', 'image', 'unknown'
 * (Windows/macOS drags where Chrome leaves `item.type` blank until `drop`), or null.
 * Ignores internal page drags and known non-media MIME types.
 */
export function detectDraggedMediaKind(
  event: DragEvent,
  isInternalDrag = false
): DraggedMediaKind | null {
  if (isInternalDrag) return null;

  const dt = event.dataTransfer;
  if (!dt) return null;

  const hasFilesType = dt.types && Array.from(dt.types).includes('Files');
  if (!hasFilesType) return null;

  const items = dt.items;
  if (items && items.length > 0) {
    let sawFileItem = false;
    let sawVideo = false;
    let sawImage = false;
    let sawUnknown = false;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind !== 'file') continue;
      sawFileItem = true;
      if (item.type.startsWith('video/')) {
        sawVideo = true;
      } else if (item.type.startsWith('image/')) {
        sawImage = true;
      } else if (!item.type) {
        sawUnknown = true;
      }
    }

    if (sawFileItem) {
      if (sawVideo && !sawImage) return 'video';
      if (sawImage && !sawVideo) return 'image';
      if (sawVideo || sawImage || sawUnknown) return 'unknown';
      return null;
    }
  }

  return 'unknown';
}

/**
 * Backwards-compatible check returning true for video or unknown-MIME OS file drags.
 */
export function isDraggingVideoFile(
  event: DragEvent,
  isInternalDrag = false
): boolean {
  const kind = detectDraggedMediaKind(event, isInternalDrag);
  return kind === 'video' || kind === 'unknown';
}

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

export function extractDroppedImageFile(event: DragEvent): File | null {
  const files = event.dataTransfer?.files;
  if (!files || files.length === 0) return null;
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    if (
      file.size > 0 &&
      file.size <= MAX_FETCH_IMAGE_BYTES &&
      (file.type.startsWith('image/') || IMAGE_EXT_RE.test(file.name))
    ) {
      return file;
    }
  }
  return null;
}

export class VideoDropZoneManager {
  private host: HTMLDivElement | null = null;
  private trayEl: HTMLDivElement | null = null;
  private activeKind: DraggedMediaKind | null = null;
  private imageCompressCapMb = 10;
  private watchdogTimer: number | null = null;
  private hideAnimTimer: number | null = null;
  private closing = false;

  constructor(
    private readonly onVideoDropped: (file: File) => void,
    private readonly onImageDropped: (file: File, mode: 'png' | 'compress') => void,
    private readonly onUnsupportedFile?: (filename: string) => void
  ) {}

  setImageCompressCapMb(mb: number): void {
    if (Number.isFinite(mb) && mb >= 1 && mb <= 50) {
      this.imageCompressCapMb = Math.round(mb);
    }
  }

  show(kind: DraggedMediaKind = 'video'): void {
    this.resetWatchdog();
    if (
      this.host &&
      document.getElementById(DROP_HOST_ID) &&
      !this.closing &&
      this.activeKind === kind
    ) {
      return;
    }

    this.removeImmediate();

    const host = document.createElement('div');
    host.id = DROP_HOST_ID;
    const shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = DROP_STYLES;
    shadow.appendChild(style);

    const tray = document.createElement('div');
    tray.className = 'tray';

    const createTarget = (opts: {
      icon: 'arrow' | 'compress';
      idleTitle: string;
      hoverTitle: string;
      subtitle: string;
      single?: boolean;
      compressStyle?: boolean;
      imageMode: 'png' | 'compress';
    }): HTMLDivElement => {
      const zone = document.createElement('div');
      zone.className = `zone${opts.single ? ' single' : ''}${opts.compressStyle ? ' compress' : ''}`;

      const inner = document.createElement('div');
      inner.className = 'inner';

      const iconBox = document.createElement('div');
      iconBox.className = 'icon-box';
      iconBox.appendChild(createDropIconSvg(opts.icon));
      inner.appendChild(iconBox);

      const textCol = document.createElement('div');
      textCol.className = 'text-col';

      const title = document.createElement('div');
      title.className = 'title';
      title.textContent = opts.idleTitle;

      const subtitle = document.createElement('div');
      subtitle.className = 'subtitle';
      subtitle.textContent = opts.subtitle;

      textCol.appendChild(title);
      textCol.appendChild(subtitle);
      inner.appendChild(textCol);
      zone.appendChild(inner);

      const accent = document.createElement('div');
      accent.className = 'accent-line';
      zone.appendChild(accent);

      let depth = 0;
      zone.addEventListener('dragenter', (e) => {
        e.preventDefault();
        e.stopPropagation();
        depth++;
        zone.classList.add('over');
        title.textContent = opts.hoverTitle;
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
        depth = Math.max(0, depth - 1);
        if (depth === 0) {
          zone.classList.remove('over');
          title.textContent = opts.idleTitle;
        }
      });

      zone.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        depth = 0;
        const videoFile = extractDroppedVideoFile(e);
        const imageFile = !videoFile ? extractDroppedImageFile(e) : null;
        const firstDropped = e.dataTransfer?.files?.[0];
        this.hide();

        if (videoFile) {
          this.onVideoDropped(videoFile);
        } else if (imageFile) {
          this.onImageDropped(imageFile, opts.imageMode);
        } else if (firstDropped && this.onUnsupportedFile) {
          this.onUnsupportedFile(firstDropped.name || 'file');
        }
      });

      return zone;
    };

    const cap = this.imageCompressCapMb;
    if (kind === 'video') {
      tray.appendChild(
        createTarget({
          icon: 'arrow',
          idleTitle: 'Drop video to convert to gif',
          hoverTitle: 'Release to convert to gif',
          subtitle: 'mp4, mov, webm · original size · under 50mb',
          single: true,
          imageMode: 'png',
        })
      );
    } else if (kind === 'image') {
      tray.appendChild(
        createTarget({
          icon: 'arrow',
          idleTitle: 'Convert to png',
          hoverTitle: 'Release for lossless png',
          subtitle: 'Save png & add to top-right dock',
          imageMode: 'png',
        })
      );
      tray.appendChild(
        createTarget({
          icon: 'compress',
          idleTitle: `Compress under ${cap}mb`,
          hoverTitle: `Release to fit under ${cap}mb`,
          subtitle: 'Auto-shrink & download locally',
          compressStyle: true,
          imageMode: 'compress',
        })
      );
    } else {
      tray.appendChild(
        createTarget({
          icon: 'arrow',
          idleTitle: 'Drop video or image',
          hoverTitle: 'Release to convert',
          subtitle: 'Video → gif (<50mb) · Image → png',
          imageMode: 'png',
        })
      );
      tray.appendChild(
        createTarget({
          icon: 'compress',
          idleTitle: `Compress image (<${cap}mb)`,
          hoverTitle: `Release to fit under ${cap}mb`,
          subtitle: 'Auto-shrink large images locally',
          compressStyle: true,
          imageMode: 'compress',
        })
      );
    }

    shadow.appendChild(tray);
    (document.documentElement || document.body).appendChild(host);
    this.host = host;
    this.trayEl = tray;
    this.activeKind = kind;
    this.closing = false;
  }

  hide(): void {
    this.clearWatchdog();
    if (!this.host || this.closing) return;
    this.closing = true;
    const tray = this.trayEl;
    if (tray) {
      tray.classList.add('closing');
      this.hideAnimTimer = window.setTimeout(() => this.removeImmediate(), 190);
    } else {
      this.removeImmediate();
    }
  }

  private resetWatchdog(): void {
    this.clearWatchdog();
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
    if (this.hideAnimTimer !== null) {
      window.clearTimeout(this.hideAnimTimer);
      this.hideAnimTimer = null;
    }
    this.closing = false;
    this.trayEl = null;
    this.activeKind = null;
    if (this.host) {
      this.host.remove();
      this.host = null;
    }
    const existing = document.getElementById(DROP_HOST_ID);
    if (existing) existing.remove();
  }
}
