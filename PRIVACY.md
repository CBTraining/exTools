# Privacy Policy for exTools

Last updated: December 17, 2026

## Overview

**exTools** is a local-first Chrome extension. All media processing, file conversion, image compression, URL cleaning, and color sampling happen entirely on your device inside your browser.

## Data Collection

exTools does **not** collect, store, sell, or transmit any personal information, browsing history, analytics, telemetry, or user media to any external server.

- **No remote servers or analytics**: exTools does not send data to developer servers or third-party tracking services.
- **No OS clipboard reading**: exTools does not request the `clipboardRead` permission and cannot read your system clipboard.
- **Local storage only**: Your extension settings, recent gif conversion metadata, and recent picked color swatches are saved strictly in Chrome's local/sync extension storage (`chrome.storage`). The temporary PNG thumbnail stack is stored in Chrome's in-memory session storage (`chrome.storage.session`) and is cleared when you dismiss it or close your browser session.

## Permissions Used

- **contextMenus**: Adds exTools options to your browser right-click menu.
- **downloads**: Saves locally converted gif, png, jpg, and compressed image files to your Downloads folder.
- **offscreen**: Runs local WebGL2, Canvas, and Web Worker media conversions inside an MV3 offscreen document.
- **storage**: Stores your extension preferences, recent conversion history, color swatches, and temporary session PNG stack.
- **activeTab** and **scripting**: Lets exTools interact with the active tab when you trigger an action or view the PNG stack.
- **clipboardWrite**: Writes converted PNGs, cleaned links, or picked hex colors to your clipboard only when you explicitly invoke those actions.
- **Host permissions (`<all_urls>`)**: Allows right-click actions and the drag-and-drop converter to work on webpages you visit, and allows local offscreen fetching of user-selected images and videos strictly for conversion. Public webpages are blocked from fetching local or private network addresses.

## Contact

If you have questions about this privacy policy, please open an issue at:
https://github.com/CBTraining/exTools/issues
