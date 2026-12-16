import { formatBytes } from '../shared/storage.js';
import type { ImageShelfPayload } from '../shared/types.js';
import { ensureQuicksandLoaded, EXTOOLS_FONT_FAMILY } from './font-loader.js';

const DOCK_HOST_ID = 'extools-image-dock-host';

const DOCK_STYLES = `
  :host {
    all: initial;
    position: fixed;
    top: 18px;
    right: 18px;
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
    touch-action: none;
    animation: cc-dock-in 0.24s cubic-bezier(0.16, 1, 0.3, 1);
    transition: opacity 0.2s ease, transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.18s ease;
  }

  .card:hover {
    border-color: rgba(163, 230, 53, 0.38);
  }

  .card.swiping {
    transition: border-color 0.18s ease;
    cursor: grabbing;
    user-select: none;
  }

  .card.dragging {
    border-color: rgba(45, 212, 191, 0.72);
    transform: scale(0.97);
    opacity: 0.78;
  }

  .card.closing {
    opacity: 0;
    transform: translateX(36px) scale(0.97);
    pointer-events: none;
  }

  .card.closing-up {
    opacity: 0;
    transform: translateY(-44px) scale(0.96);
    pointer-events: none;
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
    cursor: grab;
    user-select: none;
  }

  .top-row:active {
    cursor: grabbing;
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
    color: rgba(255, 255, 255, 0.72);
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
    transition: opacity 0.16s ease;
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
    cursor: grab;
    user-select: none;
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

  .accent-line {
    height: 2px;
    width: 100%;
    background: linear-gradient(90deg, #a3e635 0%, #2dd4bf 52%, #a855f7 100%);
  }

  @media (prefers-reduced-motion: reduce) {
    .card,
    .thumb-img {
      animation: none !important;
      transition: none !important;
    }
  }
`;

const SVG_NS = 'http://www.w3.org/2000/svg';

function createImageIconSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('fill', 'none');

  const defs = document.createElementNS(SVG_NS, 'defs');
  const grad = document.createElementNS(SVG_NS, 'linearGradient');
  grad.setAttribute('id', 'cc-dock-grad');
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

  const rect = document.createElementNS(SVG_NS, 'rect');
  rect.setAttribute('x', '2.5');
  rect.setAttribute('y', '3.5');
  rect.setAttribute('width', '15');
  rect.setAttribute('height', '13');
  rect.setAttribute('rx', '2.5');
  rect.setAttribute('stroke', 'url(#cc-dock-grad)');
  rect.setAttribute('stroke-width', '1.7');
  svg.appendChild(rect);

  const dot = document.createElementNS(SVG_NS, 'circle');
  dot.setAttribute('cx', '7');
  dot.setAttribute('cy', '7.8');
  dot.setAttribute('r', '1.3');
  dot.setAttribute('fill', 'url(#cc-dock-grad)');
  svg.appendChild(dot);

  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M4.5 14L8.2 10.4L10.8 12.8L13.2 10.6L16 14');
  path.setAttribute('stroke', 'url(#cc-dock-grad)');
  path.setAttribute('stroke-width', '1.6');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.appendChild(path);

  return svg;
}

function base64ToPngBlob(base64: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: 'image/png' });
}

export class ImageDockManager {
  private host: HTMLDivElement | null = null;
  private cardEl: HTMLDivElement | null = null;
  private activeBlobUrl: string | null = null;
  private activeShelfToken: string | null = null;
  private dismissing = false;
  private wheelResetTimer: number | null = null;
  private readonly onPageHideBound: () => void;

  constructor(
    private readonly onDownloadPng: (shelfToken: string) => void,
    private readonly onDismissShelf: (shelfToken: string) => void
  ) {
    // Only clean up this tab's local blob URL on navigation — never dismiss the global shelf
    this.onPageHideBound = () => this.cleanupLocalDom();
  }

  show(payload: ImageShelfPayload, writeToClipboard: boolean): void {
    // Idempotent: if this exact shelf is already mounted on this tab, avoid flickering
    if (
      this.activeShelfToken === payload.shelfToken &&
      this.host &&
      document.getElementById(DOCK_HOST_ID) &&
      !this.dismissing
    ) {
      if (writeToClipboard) {
        void this.tryCopyBlobToClipboard(base64ToPngBlob(payload.pngBase64));
      }
      return;
    }

    this.cleanupLocalDom();
    ensureQuicksandLoaded();

    const pngBlob = base64ToPngBlob(payload.pngBase64);
    const pngFile = new File([pngBlob], payload.filename, { type: 'image/png' });
    const blobUrl = URL.createObjectURL(pngBlob);
    this.activeBlobUrl = blobUrl;
    this.activeShelfToken = payload.shelfToken;
    this.dismissing = false;

    if (writeToClipboard) {
      void this.tryCopyBlobToClipboard(pngBlob);
    }

    const host = document.createElement('div');
    host.id = DOCK_HOST_ID;
    const shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = DOCK_STYLES;
    shadow.appendChild(style);

    const card = document.createElement('div');
    card.className = 'card';
    this.cardEl = card;

    // Top bar (pointer-swipeable to dismiss)
    const topRow = document.createElement('div');
    topRow.className = 'top-row';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'title-wrap';
    titleWrap.appendChild(createImageIconSvg());

    const titleText = document.createElement('span');
    titleText.className = 'title-text';
    titleText.textContent = 'Ready as png';
    titleWrap.appendChild(titleText);
    topRow.appendChild(titleWrap);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'close-btn';
    closeBtn.textContent = '×';
    closeBtn.title = 'Dismiss';
    closeBtn.addEventListener('click', () => this.dismissUser('right'));
    topRow.appendChild(closeBtn);
    card.appendChild(topRow);

    // Draggable thumbnail stage (drag out as real PNG file)
    const stage = document.createElement('div');
    stage.className = 'thumb-stage';
    stage.draggable = true;

    const img = document.createElement('img');
    img.className = 'thumb-img';
    img.src = blobUrl;
    img.alt = payload.filename;
    img.decoding = 'async';
    img.draggable = true;
    stage.appendChild(img);

    const dragHint = document.createElement('div');
    dragHint.className = 'drag-hint';
    dragHint.textContent = 'Drag out as png';
    stage.appendChild(dragHint);

    const onDragStart = (event: DragEvent) => {
      card.classList.add('dragging');
      const dt = event.dataTransfer;
      if (!dt) return;
      dt.effectAllowed = 'copy';

      try {
        dt.items.clear();
        dt.items.add(pngFile);
      } catch {
        // Fallback below still handles native & URI drops
      }

      try {
        dt.setData('DownloadURL', `image/png:${payload.filename}:${blobUrl}`);
      } catch {
        // Ignore if blocked
      }

      try {
        dt.setData('text/uri-list', blobUrl);
        dt.setData('text/plain', payload.filename);
      } catch {
        // Ignore
      }
    };

    const onDragEnd = () => {
      card.classList.remove('dragging');
    };

    stage.addEventListener('dragstart', onDragStart);
    stage.addEventListener('dragend', onDragEnd);
    card.appendChild(stage);

    // Metadata + compact Save / Copy buttons (frame is also pointer-swipeable)
    const metaRow = document.createElement('div');
    metaRow.className = 'meta-row';

    const metaText = document.createElement('div');
    metaText.className = 'meta-text';

    const fileName = document.createElement('div');
    fileName.className = 'file-name';
    fileName.textContent = payload.filename;
    fileName.title = payload.filename;

    const fileStats = document.createElement('div');
    fileStats.className = 'file-stats';
    fileStats.textContent = `${payload.width}×${payload.height} · ${formatBytes(payload.bytes)}`;

    metaText.appendChild(fileName);
    metaText.appendChild(fileStats);
    metaRow.appendChild(metaText);

    const btnGroup = document.createElement('div');
    btnGroup.className = 'btn-group';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'mini-btn';
    copyBtn.textContent = 'Copy';
    copyBtn.addEventListener('click', () => {
      void this.tryCopyBlobToClipboard(pngBlob).then((ok) => {
        copyBtn.textContent = ok ? 'Copied' : 'Copy';
        window.setTimeout(() => {
          copyBtn.textContent = 'Copy';
        }, 1400);
      });
    });

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'mini-btn';
    saveBtn.textContent = 'Save';
    saveBtn.addEventListener('click', () => {
      this.onDownloadPng(payload.shelfToken);
    });

    btnGroup.appendChild(copyBtn);
    btnGroup.appendChild(saveBtn);
    metaRow.appendChild(btnGroup);
    card.appendChild(metaRow);

    // Subtle lime -> teal -> purple static hairline
    const accentLine = document.createElement('div');
    accentLine.className = 'accent-line';
    card.appendChild(accentLine);

    this.attachSwipeToDismiss(card, stage);

    shadow.appendChild(card);
    (document.documentElement || document.body).appendChild(host);
    this.host = host;

    window.addEventListener('pagehide', this.onPageHideBound, { once: true });
  }

  /**
   * Supports dismissing the card by:
   *  1) Pointer swipe right or up on the card chrome (outside thumbnail drag & buttons)
   *  2) Horizontal two-finger trackpad swipe (`wheel` deltaX) anywhere on the card
   */
  private attachSwipeToDismiss(card: HTMLDivElement, stage: HTMLDivElement): void {
    let pointerId: number | null = null;
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let lastDx = 0;
    let lastDy = 0;

    card.addEventListener('pointerdown', (e: PointerEvent) => {
      if (e.button !== 0 || this.dismissing) return;
      const target = e.target as Node | null;
      if (!target) return;
      // Do not hijack thumbnail PNG drag-out or button clicks
      if (stage.contains(target)) return;
      if (target instanceof Element && target.closest('button')) return;

      pointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      startTime = performance.now();
      lastDx = 0;
      lastDy = 0;
      card.setPointerCapture(pointerId);
      card.classList.add('swiping');
    });

    card.addEventListener('pointermove', (e: PointerEvent) => {
      if (pointerId === null || e.pointerId !== pointerId || this.dismissing) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      lastDx = dx;
      lastDy = dy;

      // Rubber-band left/down, smooth 1:1 tracking right or up
      const tx = dx >= 0 ? dx : dx * 0.2;
      const ty = dy <= 0 ? dy : dy * 0.2;
      const progress = Math.min(1, Math.max(tx / 120, -ty / 90));
      card.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
      card.style.opacity = String(Math.max(0.25, 1 - progress * 0.65));
    });

    const finishPointerSwipe = (e: PointerEvent) => {
      if (pointerId === null || e.pointerId !== pointerId) return;
      try {
        card.releasePointerCapture(pointerId);
      } catch {
        // Ignore if capture already lost
      }
      pointerId = null;
      card.classList.remove('swiping');

      const elapsed = Math.max(16, performance.now() - startTime);
      const vx = lastDx / elapsed;
      const vy = lastDy / elapsed;

      if (lastDx > 60 || (lastDx > 24 && vx > 0.42)) {
        this.dismissUser('right');
      } else if (lastDy < -50 || (lastDy < -20 && vy < -0.42)) {
        this.dismissUser('up');
      } else {
        card.style.transform = '';
        card.style.opacity = '';
      }
    };

    card.addEventListener('pointerup', finishPointerSwipe);
    card.addEventListener('pointercancel', finishPointerSwipe);

    // Two-finger trackpad horizontal swipe away
    let wheelAccumX = 0;
    card.addEventListener(
      'wheel',
      (e: WheelEvent) => {
        if (this.dismissing) return;
        if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || Math.abs(e.deltaX) < 2) {
          return;
        }
        e.preventDefault();

        // Support swiping right cleanly (standard or natural trackpad deltaX)
        wheelAccumX += Math.abs(e.deltaX);
        const visualX = Math.min(140, wheelAccumX * 0.9);
        card.style.transform = `translate3d(${visualX}px, 0, 0)`;
        card.style.opacity = String(Math.max(0.25, 1 - (visualX / 130) * 0.65));

        if (this.wheelResetTimer !== null) {
          window.clearTimeout(this.wheelResetTimer);
        }

        if (wheelAccumX >= 72) {
          wheelAccumX = 0;
          this.dismissUser('right');
          return;
        }

        this.wheelResetTimer = window.setTimeout(() => {
          wheelAccumX = 0;
          if (!this.dismissing) {
            card.style.transform = '';
            card.style.opacity = '';
          }
        }, 160);
      },
      { passive: false }
    );
  }

  /**
   * Called when background broadcasts HIDE_IMAGE_SHELF (dismissed from another tab).
   */
  hideFromRemote(shelfToken?: string): void {
    if (shelfToken && this.activeShelfToken && shelfToken !== this.activeShelfToken) {
      return;
    }
    this.animateAndCleanup('right', false);
  }

  private dismissUser(direction: 'right' | 'up'): void {
    this.animateAndCleanup(direction, true);
  }

  private animateAndCleanup(direction: 'right' | 'up', notifyBackground: boolean): void {
    if (this.dismissing) return;
    this.dismissing = true;

    const token = this.activeShelfToken;
    if (notifyBackground && token) {
      this.onDismissShelf(token);
    }

    const card = this.cardEl;
    if (card) {
      card.style.transform = '';
      card.style.opacity = '';
      card.classList.add(direction === 'up' ? 'closing-up' : 'closing');
      window.setTimeout(() => {
        this.cleanupLocalDom();
      }, 210);
    } else {
      this.cleanupLocalDom();
    }
  }

  private cleanupLocalDom(): void {
    window.removeEventListener('pagehide', this.onPageHideBound);
    if (this.wheelResetTimer !== null) {
      window.clearTimeout(this.wheelResetTimer);
      this.wheelResetTimer = null;
    }
    if (this.activeBlobUrl) {
      URL.revokeObjectURL(this.activeBlobUrl);
      this.activeBlobUrl = null;
    }
    this.activeShelfToken = null;
    this.cardEl = null;
    this.dismissing = false;
    if (this.host) {
      this.host.remove();
      this.host = null;
    }
    const existing = document.getElementById(DOCK_HOST_ID);
    if (existing) existing.remove();
  }

  private async tryCopyBlobToClipboard(pngBlob: Blob): Promise<boolean> {
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof ClipboardItem !== 'undefined'
      ) {
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/png': pngBlob }),
        ]);
        return true;
      }
    } catch {
      // Document may not be focused; ignore cleanly
    }
    return false;
  }
}
