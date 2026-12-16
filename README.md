# exTools — Minimal Right-Click Chrome Extension

**exTools** is a Manifest V3 Chrome extension built around a modular right-click `ActionRegistry` — 100% local in-browser processing with GPU + Web Worker acceleration and zero external servers.

## Features

- **Video to gif** (right-click any video, including videos behind transparent player overlays):
  - **Save as gif** — instant one-click conversion with smart defaults and a floating progress toast.
  - **Save as gif (under 50mb)** — adaptive multi-pass optimizer guaranteed to keep the output under 50 mb (customizable in the popup).
  - **Save as gif (custom...)** — trim start/end time, pick frame rate, max width, color palette, ordered dithering, and custom file-size cap.
  - Hardware-accelerated **WebGL2 GPU** downscaling + Bayer dithering, **multi-core Web Worker** quantization pool, O(1) streaming RAM, and GIF89a delta-transparency compression.
- **Image shelf** (copy any image → drag out as png):
  - Right-click → **Copy image as png**, press `Ctrl/Cmd+C` on an image, or use Chrome's native **Copy image**.
  - Pre-converts WebP / AVIF / JPEG / GIF / SVG → lossless `.png` (zero-reencode fast path when already PNG) and pops up a sleek top-right thumbnail you can drag straight into Discord, Slack, Gmail, Figma, or Desktop/Finder/Explorer.
- **Modular right-click registry (`src/actions/`)**:
  - Toggle actions individually from the popup and plug in new modules cleanly.

## Load in Chrome

The pre-built extension is already included in `dist/`:

1. Clone or download ZIP from this repository and unzip it.
2. Open `chrome://extensions` in Google Chrome and enable **Developer mode**.
3. Click **Load unpacked** and select the **`dist/`** folder.

## Development & Tests

```bash
npm install
npm run typecheck   # TypeScript strict check
npm run build       # Bundle MV3 extension into dist/
npm test            # Run unit & security tests
npm run test:e2e    # Run headless Chromium end-to-end verification
```
