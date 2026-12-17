# exTools

**exTools** is a minimal Manifest V3 Chrome extension built around a modular right-click `ActionRegistry`, with 100% local in-browser processing, GPU and Web Worker acceleration, and zero external servers.

## Features

- **Video to gif** (right-click any video, including videos behind transparent player overlays):
  - **Save as gif**: instant one-click conversion with smart defaults and a floating progress toast.
  - **Save as gif (under 50mb)**: adaptive multi-pass optimizer guaranteed to keep the output under 50mb (customizable in the popup).
  - **Save as gif (custom...)**: trim start/end time, adjust speed (`0.5×` to `2×`), choose normal, reverse, or boomerang playback, and pick frame rate, max width, color palette, dithering, and a custom file-size cap.
  - **Grab video frame as png**: capture the exact current video frame as a lossless png and open it in the top-right draggable dock.
  - Hardware-accelerated **WebGL2 GPU** downscaling + Bayer dithering, **multi-core Web Worker** quantization pool, O(1) streaming memory, and GIF89a delta-transparency compression.
- **Image tools & draggable png stack**:
  - **Copy image as png** or in-Chrome `Ctrl/Cmd+C` (never reads your OS clipboard): pre-converts WebP, AVIF, JPEG, GIF, or SVG to lossless `.png` (zero-reencode fast path when already png) and stacks up to 5 recent thumbnails in a persistent top-right dock across tabs until you close or swipe them away.
  - **Save image as png** / **Save image as jpg**: instant local format conversion and download.
- **Floating media drop zone**:
  - Drag local video files (`.mp4`, `.mov`, `.webm`, `.mkv`) into Chrome to convert at original size under 50mb and auto-download as a gif.
  - Drag local image files into Chrome to convert to lossless `.png` (saved and added to the dock) or compress under your mb limit (default 10mb).
- **Quick tools**:
  - **Copy clean link**: strips `utm_*`, `fbclid`, `gclid`, `si`, `igsh`, Amazon tracking params, and more while keeping functional query parameters.
  - **Pick color**: sample any pixel on screen with Chrome's native eyedropper from the right-click menu or popup, with clickable recent color swatches.

## Load in Chrome

The pre-built extension is included in `dist/`:

1. Clone or download the ZIP from this repository and unzip it.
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
