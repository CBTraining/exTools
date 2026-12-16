# ContextCraft — Modular Right-Click Chrome Extension

**ContextCraft** is a Manifest V3 Chrome extension built around a modular right-click `ActionRegistry`, starting with instant **Video → GIF** conversion directly inside the browser (100% local, zero external servers).

## Features

- **Right-click any video** (including videos hidden behind transparent player overlays):
  - **Save as GIF** — instant one-click conversion with smart defaults & a floating progress toast.
  - **Save as GIF (Under 50MB)** — instant conversion with an adaptive multi-pass size optimizer that automatically tunes resolution, FPS, and palette depth until the output GIF is strictly under **50 MB** (customizable in the extension popup).
  - **Save as GIF (Custom...)** — opens an interactive on-page overlay to trim start/end time, pick FPS, max width, color palette, ordered dithering, and custom file-size cap (`8 MB`, `10 MB`, `25 MB`, `50 MB`, or any custom MB).
- **3-tier video extraction**:
  1. Direct CORS-free fetch in an MV3 offscreen document (fastest, exact frame seeking).
  2. Automatic same-origin `blob:` fetch & `captureStream()` / `MediaRecorder` fallback for MediaSource streams.
  3. Clear error reporting for DRM-protected streams.
- **Modular Action Registry (`src/actions/`)**:
  - Toggle individual right-click actions on/off from the extension popup.
  - Plug in new right-click modules for images, links, text, or audio in minutes.

## Build & Load in Chrome

```bash
npm install
npm run build
```

1. Open `chrome://extensions` in Google Chrome.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select the `dist/` folder inside this directory.
4. Right-click any HTML5 video on the web → **ContextCraft** → **Save as GIF** / **Save as GIF (Under 50MB)** / **Save as GIF (Custom...)**.

## Adding New Right-Click Actions

ContextCraft is designed so adding a new right-click feature requires just two steps:

1. Create a new module under `src/actions/<your-action>/index.ts` implementing `ContextActionModule`:

```ts
import type { ContextActionModule } from '../types.js';

export function createLinkCleanerModule(): ContextActionModule {
  return {
    id: 'link-cleaner',
    name: 'Clean Links',
    description: 'Strip tracking parameters from links.',
    actions: [
      {
        id: 'link-copy-clean',
        getTitle: () => 'Copy Clean URL',
        description: 'Remove utm_*, fbclid, and tracking query params.',
        contexts: ['link'],
        defaultEnabled: true,
        execute: async ({ info, tab }) => {
          // Your action logic here
        },
      },
    ],
  };
}
```

2. Register it in `src/actions/index.ts`:

```ts
registry.registerModule(createLinkCleanerModule());
```

Context menu creation, popup enable/disable toggles, and click routing wire up automatically.

## Development & Tests

```bash
npm run typecheck   # TypeScript strict check
npm run build       # Bundle MV3 extension into dist/
npm test            # Run unit tests (size planner, GIF encoder, registry)
npm run test:e2e    # Run headless Chrome end-to-end extension verification
```
