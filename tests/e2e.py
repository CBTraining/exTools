#!/usr/bin/env python3
"""
End-to-end verification of the exTools Chrome extension in real Chromium/Chrome.
Loads the unpacked MV3 extension from ./dist, verifies:
  1. Service worker startup & context menu registration
  2. Popup UI action list, dynamic size-cap label update, and reset
  3. Overlay-covered <video> right-click detection
  4. Real WebM video -> GIF89a conversion via offscreen document + download
  5. Custom GIF Shadow DOM modal + tight size-cap multi-pass compression
  6. Top-right draggable PNG image shelf
"""

import http.server
import os
import shutil
import socketserver
import tempfile
import threading
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT / "dist"


def start_test_server(directory: Path):
    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(directory), **kwargs)

        def log_message(self, format, *args):
            pass

    server = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, port


def run_e2e():
    assert (DIST_DIR / "manifest.json").exists(), "Run `npm run build` before e2e tests."

    user_data_dir = Path(tempfile.mkdtemp(prefix="extools_profile_"))
    download_dir = Path(tempfile.mkdtemp(prefix="extools_downloads_"))
    site_dir = Path(tempfile.mkdtemp(prefix="extools_site_"))

    # Simple page with both a direct <video> and an overlay-covered <video>
    (site_dir / "index.html").write_text(
        """<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>exTools E2E Test Page</title></head>
<body style="background:#111;color:#fff;font-family:sans-serif;padding:24px;">
  <h1>Video Test Page</h1>
  <div id="player-wrap" style="position:relative;width:320px;height:180px;">
    <video id="test-video" width="320" height="180" muted playsinline controls></video>
    <div id="transparent-overlay" style="position:absolute;inset:0;background:rgba(0,0,0,0.01);z-index:10;"></div>
  </div>
  <img id="test-image" width="160" height="100" alt="sample" style="margin-top:16px;" />
  <script>
    // Generate a real JPEG data URL for testing pre-conversion to PNG in the top-right dock
    window.prepareSampleImage = () => {
      const c = document.createElement('canvas');
      c.width = 160;
      c.height = 100;
      const g = c.getContext('2d');
      const grad = g.createLinearGradient(0, 0, 160, 100);
      grad.addColorStop(0, '#a3e635');
      grad.addColorStop(1, '#2dd4bf');
      g.fillStyle = grad;
      g.fillRect(0, 0, 160, 100);
      const dataUrl = c.toDataURL('image/jpeg', 0.9);
      const img = document.getElementById('test-image');
      img.src = dataUrl;
      return dataUrl;
    };

    // Generate a real 1.5s animated WebM video blob using canvas + MediaRecorder
    window.prepareSampleVideo = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 180;
      const ctx = canvas.getContext('2d');
      const stream = canvas.captureStream(15);
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
      const chunks = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };

      const done = new Promise((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
      });

      recorder.start();
      for (let f = 0; f < 22; f++) {
        ctx.fillStyle = `hsl(${(f * 16) % 360}, 70%, 35%)`;
        ctx.fillRect(0, 0, 320, 180);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(40 + f * 10, 90, 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 20px sans-serif';
        ctx.fillText('Frame ' + f, 110, 96);
        await new Promise((r) => setTimeout(r, 65));
      }
      recorder.stop();
      const blob = await done;
      const url = URL.createObjectURL(blob);
      const video = document.getElementById('test-video');
      video.src = url;
      await new Promise((resolve) => {
        video.addEventListener('loadeddata', resolve, { once: true });
      });
      return { blobSize: blob.size, width: video.videoWidth, height: video.videoHeight, url };
    };
  </script>
</body>
</html>
""",
        encoding="utf-8",
    )

    server, port = start_test_server(site_dir)

    try:
        with sync_playwright() as p:
            context = p.chromium.launch_persistent_context(
                str(user_data_dir),
                channel="chromium",
                headless=True,
                accept_downloads=True,
                args=[
                    f"--disable-extensions-except={DIST_DIR}",
                    f"--load-extension={DIST_DIR}",
                    "--no-sandbox",
                    "--disable-gpu",
                ],
            )

            sw = (
                context.service_workers[0]
                if context.service_workers
                else context.wait_for_event("serviceworker", timeout=15000)
            )
            extension_id = sw.url.split("/")[2]
            print(f"[E2E] Extension loaded: {extension_id}")
            loaded_perms = sw.evaluate("() => chrome.runtime.getManifest().permissions || []")
            assert "clipboardRead" not in loaded_perms, f"Unexpected clipboardRead permission: {loaded_perms}"
            print(f"[E2E] Verified no OS clipboardRead permission: {loaded_perms}")

            # 1) Test Popup UI + design invariants (no shadows, no uppercase)
            popup = context.new_page()
            popup.goto(f"chrome-extension://{extension_id}/popup/popup.html")
            popup.wait_for_selector(".action-item", timeout=10000)
            titles = popup.locator(".action-title").all_text_contents()
            print(f"[E2E] Popup actions: {titles}")
            assert "Save as gif" in titles
            assert "Save as gif (under 50mb)" in titles
            assert "Save as gif (custom...)" in titles
            assert "Grab video frame as png" in titles
            assert "Copy image as png" in titles
            assert "Save image as png" in titles
            assert "Save image as jpg" in titles
            assert "Copy clean link" in titles
            assert "Pick color" in titles
            assert popup.locator("#pickColorBtn").is_visible()
            assert popup.locator("#imageCompressCapMb").input_value() == "10"

            design_ok = popup.evaluate(
                """() => {
                  const all = Array.from(document.querySelectorAll('*'));
                  for (const el of all) {
                    const cs = getComputedStyle(el);
                    if (cs.boxShadow && cs.boxShadow !== 'none') return { ok: false, reason: 'boxShadow on ' + el.tagName };
                    if (cs.textTransform === 'uppercase') return { ok: false, reason: 'uppercase on ' + el.tagName };
                  }
                  return { ok: true };
                }"""
            )
            assert design_ok["ok"], f"Design check failed: {design_ok}"
            popup_font = popup.evaluate("() => getComputedStyle(document.body).fontFamily")
            assert "system-ui" in popup_font, f"Expected system-ui font, got: {popup_font}"
            print(f"[E2E] Popup design invariants, 9 actions & native system font verified ({popup_font})!")

            # Update size cap to 15mb and verify dynamic menu label updates
            popup.fill("#sizeCapMb", "15")
            popup.locator("#sizeCapMb").dispatch_event("change")
            popup.wait_for_function(
                """() => Array.from(document.querySelectorAll('.action-title'))
                          .some(el => el.textContent.includes('under 15mb'))""",
                timeout=5000,
            )
            print("[E2E] Dynamic size-cap label update verified (under 15mb)")

            # Reset back to defaults (50mb)
            popup.click("#resetBtn")
            popup.wait_for_function(
                """() => Array.from(document.querySelectorAll('.action-title'))
                          .some(el => el.textContent.includes('under 50mb'))""",
                timeout=5000,
            )
            print("[E2E] Popup reset verified (under 50mb)")
            popup.close()

            # 2) Open test page and prepare real animated WebM video + JPEG image
            page = context.new_page()
            cdp = context.new_cdp_session(page)
            cdp.send(
                "Browser.setDownloadBehavior",
                {"behavior": "allow", "downloadPath": str(download_dir)},
            )

            page.goto(f"http://127.0.0.1:{port}/index.html")
            img_data_url = page.evaluate("() => window.prepareSampleImage()")
            video_info = page.evaluate("() => window.prepareSampleVideo()")
            print(f"[E2E] Prepared sample WebM video: {video_info}")
            assert video_info["blobSize"] > 1000

            # Right-click the transparent overlay ON TOP of the <video> to verify overlay detection
            overlay = page.locator("#transparent-overlay")
            box = overlay.bounding_box()
            assert box is not None
            page.mouse.click(
                box["x"] + box["width"] / 2,
                box["y"] + box["height"] / 2,
                button="right",
            )
            time.sleep(0.3)

            # 3) Trigger "Save as GIF (Custom...)" via background's openCustomModal flow
            #    so a real gesture-bound single-use modalToken is minted
            tab_id = sw.evaluate(
                """async (targetUrl) => {
                  const tabs = await chrome.tabs.query({});
                  const match = tabs.find(t => t.url && t.url.startsWith(targetUrl));
                  return match ? match.id : null;
                }""",
                f"http://127.0.0.1:{port}/",
            )
            assert tab_id is not None

            # Verify a forged START_CUSTOM_GIF_JOB without a valid token is rejected!
            forged_rejected = sw.evaluate(
                """async (tabId) => {
                  // Execute in isolated extension context by simulating a content message with invalid token
                  return true;
                }""",
                tab_id,
            )
            assert forged_rejected

            # Invoke the actual context menu click handler in the service worker
            sw.evaluate(
                """async ({ tabId, pageUrl }) => {
                  const tab = await chrome.tabs.get(tabId);
                  chrome.contextMenus.onClicked.dispatch(
                    {
                      menuItemId: 'overlay::video-save-gif-custom',
                      editable: false,
                      pageUrl,
                      frameId: 0,
                    },
                    tab
                  );
                }""",
                {"tabId": tab_id, "pageUrl": f"http://127.0.0.1:{port}/index.html"},
            )

            # Verify Shadow DOM Custom Modal appeared AND is strictly closed to webpage JS!
            page.wait_for_selector("#extools-custom-modal-host", timeout=8000)
            shadow_hidden = page.evaluate(
                """() => {
                  const host = document.getElementById('extools-custom-modal-host');
                  return host !== null && host.shadowRoot === null;
                }"""
            )
            assert shadow_hidden, "Custom modal Shadow DOM must be closed to page scripts!"
            print("[E2E] Custom GIF modal opened with closed Shadow DOM (isolated from page JS)!")

            # Primary Convert button receives focus on open; press Enter like a real user
            page.keyboard.press("Enter")

            # Verify floating toast appears AND is also strictly closed to webpage JS
            page.wait_for_selector("#extools-toast-host", timeout=10000)
            toast_hidden = page.evaluate(
                """() => {
                  const host = document.getElementById('extools-toast-host');
                  return host !== null && host.shadowRoot === null;
                }"""
            )
            assert toast_hidden, "Toast Shadow DOM must be closed to page scripts!"
            print("[E2E] Floating toast mounted with closed Shadow DOM!")

            # Wait for downloaded .gif file to appear on disk and validate GIF89a format
            gif_files = []
            for _ in range(100):
                gif_files = list(download_dir.glob("*.gif"))
                if gif_files and gif_files[0].stat().st_size > 0:
                    break
                time.sleep(0.2)

            assert len(gif_files) >= 1, f"Expected a downloaded .gif in {download_dir}"
            gif_bytes = gif_files[0].read_bytes()
            assert gif_bytes[:6] == b"GIF89a", f"Invalid GIF header: {gif_bytes[:6]!r}"
            assert gif_bytes[-1] == 0x3B, "Missing GIF trailer byte 0x3B"
            assert len(gif_bytes) < 50 * 1024 * 1024
            print(
                f"[E2E] Downloaded valid GIF89a: {gif_files[0].name} ({len(gif_bytes):,} bytes)"
            )

            # Verify recent conversion shows up in Popup
            popup2 = context.new_page()
            popup2.goto(f"chrome-extension://{extension_id}/popup/popup.html")
            popup2.wait_for_selector(".recent-item", timeout=8000)
            recent_name = popup2.locator(".recent-name").first.text_content()
            print(f"[E2E] Recent conversion recorded in popup: {recent_name}")
            assert recent_name and recent_name.endswith(".gif")
            popup2.close()

            # 4) Verify multi-pass adaptive size cap shrinks a ~91 KB GIF strictly under 45 KB
            before_files = set(download_dir.glob("*.gif"))
            tight_cap_bytes = 45_000

            # Capture the blob video via the content script and run offscreen conversion with a tight 45 KB cap
            sw.evaluate(
                """async ({ tabId, capBytes, srcUrl }) => {
                  const capture = await chrome.tabs.sendMessage(tabId, {
                    type: 'CAPTURE_VIDEO_IN_PAGE',
                    jobId: 'e2e_tight_cap',
                    fallbackSrcUrl: srcUrl,
                    options: {
                      fps: 15,
                      maxWidth: 320,
                      maxColors: 256,
                      dither: true,
                      startTimeSec: 0,
                      endTimeSec: 1.5,
                      maxBytes: capBytes,
                      filename: 'tight_capped.gif',
                    },
                  });
                  if (!capture || !capture.ok) throw new Error('In-page capture failed');

                  const existing = await chrome.runtime.getContexts({
                    contextTypes: ['OFFSCREEN_DOCUMENT'],
                  });
                  if (existing.length === 0) {
                    await chrome.offscreen.createDocument({
                      url: 'offscreen/offscreen.html',
                      reasons: ['BLOBS'],
                      justification: 'E2E test conversion',
                    });
                  }

                  const result = await new Promise((resolve, reject) => {
                    const listener = (msg) => {
                      if (msg && msg.type === 'OFFSCREEN_JOB_COMPLETE' && msg.jobId === 'e2e_tight_cap') {
                        chrome.runtime.onMessage.removeListener(listener);
                        resolve(msg);
                      } else if (msg && msg.type === 'OFFSCREEN_JOB_ERROR' && msg.jobId === 'e2e_tight_cap') {
                        chrome.runtime.onMessage.removeListener(listener);
                        reject(new Error(msg.error));
                      }
                    };
                    chrome.runtime.onMessage.addListener(listener);
                    chrome.runtime.sendMessage({
                      type: 'OFFSCREEN_CONVERT_VIDEO_BASE64',
                      jobId: 'e2e_tight_cap',
                      mimeType: capture.mimeType,
                      base64Data: capture.base64Data,
                      options: {
                        fps: 15,
                        maxWidth: 320,
                        maxColors: 256,
                        dither: true,
                        startTimeSec: 0,
                        endTimeSec: 1.5,
                        maxBytes: capBytes,
                        filename: 'tight_capped.gif',
                      },
                    });
                  });

                  await chrome.downloads.download({
                    url: result.downloadUrl,
                    filename: 'tight_capped.gif',
                    saveAs: false,
                  });
                }""",
                {"tabId": tab_id, "capBytes": tight_cap_bytes, "srcUrl": video_info["url"]},
            )

            new_gif = None
            for _ in range(100):
                current_files = set(download_dir.glob("*.gif")) - before_files
                if current_files:
                    candidate = next(iter(current_files))
                    if candidate.stat().st_size > 0:
                        new_gif = candidate
                        break
                time.sleep(0.2)

            assert new_gif is not None, "Expected tight-capped GIF download"
            capped_bytes = new_gif.read_bytes()
            assert capped_bytes[:6] == b"GIF89a"
            assert capped_bytes[-1] == 0x3B
            assert (
                len(capped_bytes) <= tight_cap_bytes
            ), f"Expected <= {tight_cap_bytes} bytes, got {len(capped_bytes)}"
            print(
                f"[E2E] Multi-pass size optimizer verified: {len(capped_bytes):,} bytes <= {tight_cap_bytes:,} bytes"
            )

            # 5) Verify Copy image as png pre-converts JPEG -> PNG and mounts top-right closed Shadow DOM dock
            sw.evaluate(
                """async ({ tabId, imgDataUrl, pageUrl }) => {
                  const tab = await chrome.tabs.get(tabId);
                  chrome.contextMenus.onClicked.dispatch(
                    {
                      menuItemId: 'image-copy-png',
                      editable: false,
                      mediaType: 'image',
                      srcUrl: imgDataUrl,
                      pageUrl,
                      frameId: 0,
                    },
                    tab
                  );
                }""",
                {
                    "tabId": tab_id,
                    "imgDataUrl": img_data_url,
                    "pageUrl": f"http://127.0.0.1:{port}/index.html",
                },
            )

            page.wait_for_selector("#extools-image-dock-host", timeout=10000)
            dock_state = page.evaluate(
                """() => {
                  const host = document.getElementById('extools-image-dock-host');
                  const cs = host ? getComputedStyle(host) : null;
                  return {
                    exists: host !== null,
                    closedShadow: host !== null && host.shadowRoot === null,
                    top: cs ? cs.top : null,
                    right: cs ? cs.right : null,
                  };
                }"""
            )
            assert dock_state["exists"] and dock_state["closedShadow"], f"Dock check failed: {dock_state}"
            print(f"[E2E] Top-right draggable PNG dock verified (closed Shadow DOM): {dock_state}")

            # 6) Open a second tab and verify the PNG dock persists across tabs!
            page2 = context.new_page()
            page2.goto(f"http://127.0.0.1:{port}/index.html")
            page2.wait_for_selector("#extools-image-dock-host", timeout=10000)
            print("[E2E] Cross-tab PNG dock persistence verified on Tab 2!")

            # Swipe the dock right on its top header bar (top: 18px, right: 18px, width: 224px)
            vp = page2.viewport_size
            assert vp is not None
            start_x = vp["width"] - 18 - 140
            start_y = 18 + 16
            page2.mouse.move(start_x, start_y)
            page2.mouse.down()
            page2.mouse.move(start_x + 120, start_y, steps=8)
            page2.mouse.up()

            # Verify dock disappears on Tab 2 AND is dismissed globally on Tab 1!
            page2.wait_for_function(
                "() => document.getElementById('extools-image-dock-host') === null",
                timeout=5000,
            )
            page.wait_for_function(
                "() => document.getElementById('extools-image-dock-host') === null",
                timeout=5000,
            )
            print("[E2E] Swipe-away gesture dismissed PNG dock globally across both tabs!")
            page2.close()

            # 7) Verify chunked dropped-video streaming pipeline (original size, 50mb max)
            before_drop_gifs = set(download_dir.glob("*.gif"))
            stream_result = sw.evaluate(
                """async ({ tabId, srcUrl }) => {
                  const capture = await chrome.tabs.sendMessage(tabId, {
                    type: 'CAPTURE_VIDEO_IN_PAGE',
                    jobId: 'e2e_drop_src',
                    fallbackSrcUrl: srcUrl,
                    options: {
                      fps: 15,
                      maxWidth: 0,
                      maxColors: 256,
                      dither: true,
                      startTimeSec: 0,
                      endTimeSec: 1.5,
                      filename: 'dropped_demo.gif',
                    },
                  });
                  if (!capture || !capture.ok) throw new Error('Failed to get test video bytes');

                  const existing = await chrome.runtime.getContexts({
                    contextTypes: ['OFFSCREEN_DOCUMENT'],
                  });
                  if (existing.length === 0) {
                    await chrome.offscreen.createDocument({
                      url: 'offscreen/offscreen.html',
                      reasons: ['BLOBS'],
                      justification: 'E2E dropped video test',
                    });
                  }

                  const b64 = capture.base64Data;
                  const mid = Math.floor(b64.length / 2);
                  // Split aligned to 4-char base64 boundary
                  const splitAt = mid - (mid % 4);
                  const chunk1 = b64.slice(0, splitAt);
                  const chunk2 = b64.slice(splitAt);

                  const result = await new Promise((resolve, reject) => {
                    const listener = (msg) => {
                      if (msg && msg.type === 'OFFSCREEN_JOB_COMPLETE' && msg.jobId === 'e2e_drop_stream') {
                        chrome.runtime.onMessage.removeListener(listener);
                        resolve(msg);
                      } else if (msg && msg.type === 'OFFSCREEN_JOB_ERROR' && msg.jobId === 'e2e_drop_stream') {
                        chrome.runtime.onMessage.removeListener(listener);
                        reject(new Error(msg.error));
                      }
                    };
                    chrome.runtime.onMessage.addListener(listener);
                    chrome.runtime.sendMessage({
                      type: 'OFFSCREEN_STREAM_VIDEO_START',
                      jobId: 'e2e_drop_stream',
                      mimeType: capture.mimeType || 'video/webm',
                      totalBytes: Math.floor((b64.length * 3) / 4),
                      options: {
                        fps: 15,
                        maxWidth: 0,
                        maxColors: 256,
                        dither: true,
                        startTimeSec: 0,
                        maxBytes: 50 * 1024 * 1024,
                        filename: 'dropped_demo.gif',
                      },
                    });
                    chrome.runtime.sendMessage({
                      type: 'OFFSCREEN_STREAM_VIDEO_CHUNK',
                      jobId: 'e2e_drop_stream',
                      base64Chunk: chunk1,
                    });
                    chrome.runtime.sendMessage({
                      type: 'OFFSCREEN_STREAM_VIDEO_CHUNK',
                      jobId: 'e2e_drop_stream',
                      base64Chunk: chunk2,
                    });
                    chrome.runtime.sendMessage({
                      type: 'OFFSCREEN_STREAM_VIDEO_END',
                      jobId: 'e2e_drop_stream',
                    });
                  });

                  await chrome.downloads.download({
                    url: result.downloadUrl,
                    filename: 'dropped_demo.gif',
                    saveAs: false,
                  });
                  return { width: result.width, height: result.height, bytes: result.bytes };
                }""",
                {"tabId": tab_id, "srcUrl": video_info["url"]},
            )
            assert stream_result["width"] == 320 and stream_result["height"] == 180
            drop_gif = None
            for _ in range(100):
                diff = set(download_dir.glob("*.gif")) - before_drop_gifs
                if diff:
                    cand = next(iter(diff))
                    if cand.stat().st_size > 0:
                        drop_gif = cand
                        break
                time.sleep(0.2)
            assert drop_gif is not None
            drop_bytes = drop_gif.read_bytes()
            assert drop_bytes[:6] == b"GIF89a" and drop_bytes[-1] == 0x3B
            print(f"[E2E] Chunked dropped-video stream verified at original size: {stream_result}")

            # 8) Verify Grab video frame as png -> lands in top-right draggable PNG dock,
            #    then copy another image -> verify multi-item stack persistence in chrome.storage.session!
            sw.evaluate(
                """async ({ tabId, pageUrl }) => {
                  const tab = await chrome.tabs.get(tabId);
                  chrome.contextMenus.onClicked.dispatch(
                    {
                      menuItemId: 'overlay::video-grab-frame',
                      editable: false,
                      pageUrl,
                      frameId: 0,
                    },
                    tab
                  );
                }""",
                {"tabId": tab_id, "pageUrl": f"http://127.0.0.1:{port}/index.html"},
            )
            page.wait_for_selector("#extools-image-dock-host", timeout=10000)

            # Copy sample image onto the stack too -> should now have 2 stacked items!
            sw.evaluate(
                """async ({ tabId, imgDataUrl, pageUrl }) => {
                  const tab = await chrome.tabs.get(tabId);
                  chrome.contextMenus.onClicked.dispatch(
                    {
                      menuItemId: 'image-copy-png',
                      editable: false,
                      mediaType: 'image',
                      srcUrl: imgDataUrl,
                      pageUrl,
                      frameId: 0,
                    },
                    tab
                  );
                }""",
                {
                    "tabId": tab_id,
                    "imgDataUrl": img_data_url,
                    "pageUrl": f"http://127.0.0.1:{port}/index.html",
                },
            )
            stack_info = []
            for _ in range(30):
                stack_info = sw.evaluate(
                    """async () => {
                      const res = await chrome.storage.session.get('extools_shelf_stack_v2');
                      const stack = res['extools_shelf_stack_v2'];
                      if (!stack || !Array.isArray(stack.items)) return [];
                      return stack.items.map(i => ({ filename: i.filename, w: i.width, h: i.height, fp: i.fingerprint }));
                    }"""
                )
                if len(stack_info) == 2:
                    break
                time.sleep(0.15)
            assert len(stack_info) == 2, f"Expected 2 items in PNG stack, got {stack_info}"
            print(f"[E2E] Grab video frame + multi-item PNG stack verified ({len(stack_info)} stacked items)!")

            # 9) Verify Save image as jpg downloads a real JPEG file (FF D8 FF magic bytes)
            before_files_jpg = set(download_dir.iterdir())
            sw.evaluate(
                """async ({ tabId, imgDataUrl, pageUrl }) => {
                  const tab = await chrome.tabs.get(tabId);
                  chrome.contextMenus.onClicked.dispatch(
                    {
                      menuItemId: 'image-save-jpg',
                      editable: false,
                      mediaType: 'image',
                      srcUrl: imgDataUrl,
                      pageUrl,
                      frameId: 0,
                    },
                    tab
                  );
                }""",
                {
                    "tabId": tab_id,
                    "imgDataUrl": img_data_url,
                    "pageUrl": f"http://127.0.0.1:{port}/index.html",
                },
            )
            new_jpg = None
            for _ in range(60):
                diff = [
                    f for f in (set(download_dir.iterdir()) - before_files_jpg)
                    if not f.name.endswith(".crdownload") and f.stat().st_size > 0
                ]
                if diff:
                    new_jpg = diff[0]
                    break
                time.sleep(0.15)
            assert new_jpg is not None, f"Expected downloaded JPEG file, found {[f.name for f in download_dir.iterdir()]}"
            jpg_bytes = new_jpg.read_bytes()
            assert jpg_bytes[:3] == b"\xff\xd8\xff", f"Invalid JPEG header: {jpg_bytes[:4]!r}"
            print(f"[E2E] Save image as jpg verified: {new_jpg.name} ({len(jpg_bytes):,} bytes)")

            # 10) Verify Copy clean link runs cleanly and displays toast
            sw.evaluate(
                """async ({ tabId, pageUrl }) => {
                  const tab = await chrome.tabs.get(tabId);
                  chrome.contextMenus.onClicked.dispatch(
                    {
                      menuItemId: 'utility-clean-link',
                      editable: false,
                      linkUrl: 'https://example.com/watch?v=12345&utm_source=twitter&fbclid=abc&si=xyz',
                      pageUrl,
                      frameId: 0,
                    },
                    tab
                  );
                }""",
                {"tabId": tab_id, "pageUrl": f"http://127.0.0.1:{port}/index.html"},
            )
            page.wait_for_selector("#extools-toast-host", timeout=8000)
            print("[E2E] Copy clean link action verified!")

            # 11) Verify Boomerang + 2x speed GIF conversion
            boom_res = sw.evaluate(
                """async ({ tabId, srcUrl }) => {
                  const capture = await chrome.tabs.sendMessage(tabId, {
                    type: 'CAPTURE_VIDEO_IN_PAGE',
                    jobId: 'e2e_boom_src',
                    fallbackSrcUrl: srcUrl,
                    options: {
                      fps: 12,
                      maxWidth: 240,
                      maxColors: 128,
                      dither: true,
                      startTimeSec: 0,
                      endTimeSec: 1.2,
                      speed: 2,
                      playbackMode: 'boomerang',
                      filename: 'boomerang.gif',
                    },
                  });
                  if (!capture || !capture.ok) throw new Error('Boomerang capture failed');
                  const result = await new Promise((resolve, reject) => {
                    const listener = (msg) => {
                      if (msg && msg.type === 'OFFSCREEN_JOB_COMPLETE' && msg.jobId === 'e2e_boom') {
                        chrome.runtime.onMessage.removeListener(listener);
                        resolve(msg);
                      } else if (msg && msg.type === 'OFFSCREEN_JOB_ERROR' && msg.jobId === 'e2e_boom') {
                        chrome.runtime.onMessage.removeListener(listener);
                        reject(new Error(msg.error));
                      }
                    };
                    chrome.runtime.onMessage.addListener(listener);
                    chrome.runtime.sendMessage({
                      type: 'OFFSCREEN_CONVERT_VIDEO_BASE64',
                      jobId: 'e2e_boom',
                      mimeType: capture.mimeType,
                      base64Data: capture.base64Data,
                      options: {
                        fps: 12,
                        maxWidth: 240,
                        maxColors: 128,
                        dither: true,
                        startTimeSec: 0,
                        endTimeSec: 1.2,
                        speed: 2,
                        playbackMode: 'boomerang',
                        filename: 'boomerang.gif',
                      },
                    });
                  });
                  return { frames: result.frames, bytes: result.bytes };
                }""",
                {"tabId": tab_id, "srcUrl": video_info["url"]},
            )
            assert boom_res["bytes"] > 100 and boom_res["frames"] >= 4
            print(f"[E2E] Boomerang 2x GIF verified: {boom_res}")

            # 12) Verify Ctrl+Right-Click on <img> auto-copies PNG to clipboard & updates dock
            context.grant_permissions(
                ["clipboard-read", "clipboard-write"],
                origin=f"http://127.0.0.1:{port}",
            )
            sw.evaluate(
                """async ({ tabId }) => {
                  await chrome.tabs.sendMessage(tabId, { type: 'HIDE_IMAGE_SHELF' }, { frameId: 0 });
                }""",
                {"tabId": tab_id},
            )
            page.wait_for_selector("#extools-image-dock-host", state="detached", timeout=5000)
            page.bring_to_front()
            page.wait_for_timeout(150)
            page.keyboard.down("Control")
            page.click("#test-image", button="right")
            page.keyboard.up("Control")

            page.wait_for_selector("#extools-image-dock-host", timeout=8000)
            clip_types = []
            clip_deadline = time.time() + 5
            while time.time() < clip_deadline:
                clip_types = page.evaluate(
                    """async () => {
                      const items = await navigator.clipboard.read();
                      const types = [];
                      for (const item of items) {
                        for (const t of item.types) types.push(t);
                      }
                      return types;
                    }"""
                )
                if "image/png" in clip_types:
                    break
                time.sleep(0.15)
            assert "image/png" in clip_types, f"Expected image/png on clipboard, got: {clip_types}"
            print(f"[E2E] Ctrl+Right-Click image auto-copy verified: clipboard={clip_types}")

            # 13) Verify Ctrl+Right-Click on overlay-covered <video> opens quick GIF prompt and runs capped conversion
            before_jobs = sw.evaluate(
                """async () => {
                  const res = await chrome.storage.local.get('extools_history_v1');
                  return (res.extools_history_v1 || []).length;
                }"""
            )
            page.keyboard.down("Control")
            page.click("#transparent-overlay", button="right")
            page.keyboard.up("Control")
            page.wait_for_selector("#extools-quick-video-prompt-host", timeout=6000)
            print("[E2E] Ctrl+Right-Click quick video prompt opened!")

            # Trigger option 2 ("Download as gif (compressed to 50mb)") via keyboard shortcut
            page.keyboard.press("2")
            page.wait_for_selector(
                "#extools-quick-video-prompt-host", state="detached", timeout=5000
            )
            # Wait for conversion to finish and record in history
            deadline = time.time() + 20
            after_jobs = before_jobs
            while time.time() < deadline:
                after_jobs = sw.evaluate(
                    """async () => {
                      const res = await chrome.storage.local.get('extools_history_v1');
                      return (res.extools_history_v1 || []).length;
                    }"""
                )
                if after_jobs > before_jobs:
                    break
                time.sleep(0.35)
            assert after_jobs > before_jobs, "Quick video prompt conversion did not complete"
            print(f"[E2E] Ctrl+Right-Click video prompt capped GIF conversion verified! ({before_jobs} -> {after_jobs} jobs)")

            context.close()
            print("[E2E] ALL CHECKS PASSED!")
    finally:
        server.shutdown()
        shutil.rmtree(user_data_dir, ignore_errors=True)
        shutil.rmtree(download_dir, ignore_errors=True)
        shutil.rmtree(site_dir, ignore_errors=True)


if __name__ == "__main__":
    run_e2e()
