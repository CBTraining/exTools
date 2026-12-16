import { describe, expect, it } from 'vitest';
import {
  isAllowedImageContentType,
  isAllowedVideoContentType,
  isBackgroundSender,
  isExtensionOwnedBlobUrl,
  isLocalPageOrigin,
  isOffscreenSender,
  isPopupSender,
  isPrivateOrLocalHostname,
  isSafeFetchTarget,
  isSafeHttpVideoUrl,
  isSameOriginUrl,
} from '../src/shared/security.js';
import {
  mergeSettings,
  sanitizeGifFilename,
  sanitizeGifOptions,
  sanitizePngFilename,
} from '../src/shared/storage.js';

const EXT_ID = 'abcdefghijklmnopabcdefghijklmnop';
const EXT_ORIGIN = `chrome-extension://${EXT_ID}`;
const POPUP_PREFIX = `${EXT_ORIGIN}/popup/`;
const OFFSCREEN_URL = `${EXT_ORIGIN}/offscreen/offscreen.html`;

describe('MV3 sender origin verification', () => {
  it('accepts only the exact offscreen document for offscreen messages', () => {
    expect(
      isOffscreenSender(
        { id: EXT_ID, url: OFFSCREEN_URL } as chrome.runtime.MessageSender,
        EXT_ID,
        OFFSCREEN_URL
      )
    ).toBe(true);

    // Reject content script spoofing from a tab
    expect(
      isOffscreenSender(
        {
          id: EXT_ID,
          tab: { id: 5 } as chrome.tabs.Tab,
          url: 'https://evil.example/page',
        } as chrome.runtime.MessageSender,
        EXT_ID,
        OFFSCREEN_URL
      )
    ).toBe(false);

    // Reject foreign extension ID
    expect(
      isOffscreenSender(
        { id: 'other-ext-id', url: OFFSCREEN_URL } as chrome.runtime.MessageSender,
        EXT_ID,
        OFFSCREEN_URL
      )
    ).toBe(false);
  });

  it('accepts only the popup page for settings mutations', () => {
    expect(
      isPopupSender(
        { id: EXT_ID, url: `${POPUP_PREFIX}popup.html` } as chrome.runtime.MessageSender,
        EXT_ID,
        POPUP_PREFIX
      )
    ).toBe(true);

    expect(
      isPopupSender(
        {
          id: EXT_ID,
          tab: { id: 1 } as chrome.tabs.Tab,
          url: 'https://evil.example',
        } as chrome.runtime.MessageSender,
        EXT_ID,
        POPUP_PREFIX
      )
    ).toBe(false);
  });

  it('accepts only background worker senders for offscreen/content commands', () => {
    expect(
      isBackgroundSender(
        { id: EXT_ID, url: `${EXT_ORIGIN}/background.js` } as chrome.runtime.MessageSender,
        EXT_ID,
        `${EXT_ORIGIN}/`
      )
    ).toBe(true);

    expect(
      isBackgroundSender(
        {
          id: EXT_ID,
          tab: { id: 9 } as chrome.tabs.Tab,
          url: 'https://evil.example',
        } as chrome.runtime.MessageSender,
        EXT_ID,
        `${EXT_ORIGIN}/`
      )
    ).toBe(false);
  });
});

describe('URL, credential scoping, MIME, and download guards', () => {
  it('allows only http/https video URLs and blocks file:, javascript:, data:', () => {
    expect(isSafeHttpVideoUrl('https://cdn.example.com/video.mp4')).toBe(true);
    expect(isSafeHttpVideoUrl('http://localhost:8080/clip.webm')).toBe(true);
    expect(isSafeHttpVideoUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeHttpVideoUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpVideoUrl('data:video/mp4;base64,AAAA')).toBe(false);
    expect(isSafeHttpVideoUrl('chrome://settings')).toBe(false);
  });

  it('restricts download URLs strictly to extension-owned blob URLs', () => {
    expect(
      isExtensionOwnedBlobUrl(`blob:${EXT_ORIGIN}/1234-5678`, EXT_ORIGIN)
    ).toBe(true);
    expect(
      isExtensionOwnedBlobUrl('https://evil.example/malware.exe', EXT_ORIGIN)
    ).toBe(false);
    expect(
      isExtensionOwnedBlobUrl('blob:https://evil.example/1234-5678', EXT_ORIGIN)
    ).toBe(false);
    expect(
      isExtensionOwnedBlobUrl('file:///etc/passwd', EXT_ORIGIN)
    ).toBe(false);
  });

  it('scopes ambient credentials strictly to same-origin video URLs', () => {
    expect(
      isSameOriginUrl('https://site.com/media/clip.mp4', 'https://site.com/watch/1')
    ).toBe(true);
    expect(
      isSameOriginUrl('https://cdn.other.com/clip.mp4', 'https://site.com/watch/1')
    ).toBe(false);
    expect(isSameOriginUrl('http://169.254.169.254/latest', 'https://site.com')).toBe(
      false
    );
  });

  it('rejects active document MIME types and permits video streams', () => {
    expect(isAllowedVideoContentType('video/mp4')).toBe(true);
    expect(isAllowedVideoContentType('video/webm; codecs="vp9"')).toBe(true);
    expect(isAllowedVideoContentType('application/octet-stream')).toBe(true);
    expect(isAllowedVideoContentType('text/html; charset=utf-8')).toBe(false);
    expect(isAllowedVideoContentType('application/json')).toBe(false);
    expect(isAllowedVideoContentType('image/svg+xml')).toBe(false);
    expect(isAllowedImageContentType('image/webp')).toBe(true);
    expect(isAllowedImageContentType('image/avif')).toBe(true);
    expect(isAllowedImageContentType('text/html')).toBe(false);
    expect(isAllowedImageContentType('application/javascript')).toBe(false);
  });
});

describe('Filename & options sanitization', () => {
  it('blocks path traversal, non-gif extensions, and Windows reserved names', () => {
    expect(sanitizeGifFilename('../../evil/malware.exe')).toBe('evil_malware.exe.gif');
    expect(sanitizeGifFilename('..\\..\\startup\\run.bat')).toBe('startup_run.bat.gif');
    expect(sanitizeGifFilename('CON')).toBe('clip.gif');
    expect(sanitizeGifFilename('NUL.gif')).toBe('clip.gif');
    expect(sanitizeGifFilename('my_clip.gif')).toBe('my_clip.gif');
    expect(sanitizePngFilename('../../photo.webp')).toBe('photo.png');
    expect(sanitizePngFilename('CON.jpg')).toBe('image.png');
  });

  it('clamps untrusted option values and corrupted storage safely', () => {
    const opts = sanitizeGifOptions({
      fps: 9999,
      maxWidth: -500,
      maxColors: 1,
      startTimeSec: -10,
      endTimeSec: 999999,
      maxBytes: 100,
      filename: '../bad',
    });

    expect(opts.fps).toBe(24);
    expect(opts.maxWidth).toBe(0);
    expect(opts.maxColors).toBe(16);
    expect(opts.startTimeSec).toBe(0);
    expect(opts.endTimeSec).toBe(300);
    expect(opts.maxBytes).toBe(10_000);
    expect(opts.filename).toBe('bad.gif');

    const settings = mergeSettings({
      gifDefaults: {
        fps: NaN,
        maxWidth: 99999,
        maxColors: 0,
        dither: 'yes' as unknown as boolean,
        maxDurationSec: -1,
        sizeCapMb: 99999,
      },
    });
    expect(settings.gifDefaults.fps).toBe(15);
    expect(settings.gifDefaults.maxWidth).toBe(1920);
    expect(settings.gifDefaults.maxColors).toBe(16);
    expect(settings.gifDefaults.dither).toBe(true);
    expect(settings.gifDefaults.maxDurationSec).toBe(0);
    expect(settings.gifDefaults.sizeCapMb).toBe(500);
  });
});

describe('Private-network SSRF protection', () => {
  it('blocks loopback, RFC1918, link-local, metadata, and private IPv6 hosts from public pages', () => {
    const blockedHosts = [
      'localhost',
      'sub.localhost',
      'printer.local',
      'api.internal',
      '127.0.0.1',
      '127.255.0.1',
      '10.0.0.1',
      '172.16.0.1',
      '172.31.255.254',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '[::1]',
      '[fe80::1]',
      '[fc00::1]',
      '[fd12:3456::1]',
      '[::ffff:127.0.0.1]',
      '[::ffff:7f00:1]',
      '[::ffff:c0a8:101]',
    ];

    for (const host of blockedHosts) {
      expect(isPrivateOrLocalHostname(host)).toBe(true);
      expect(isSafeFetchTarget(`http://${host}/secret.png`, false)).toBe(false);
    }

    // Public hosts pass
    expect(isPrivateOrLocalHostname('cdn.example.com')).toBe(false);
    expect(isPrivateOrLocalHostname('8.8.8.8')).toBe(false);
    expect(isPrivateOrLocalHostname('172.32.0.1')).toBe(false);
    expect(isSafeFetchTarget('https://cdn.example.com/clip.mp4', false)).toBe(true);
  });

  it('permits local fetches only when the originating page itself is local', () => {
    expect(isLocalPageOrigin('http://127.0.0.1:8080/index.html')).toBe(true);
    expect(isLocalPageOrigin('http://localhost:3000/app')).toBe(true);
    expect(isLocalPageOrigin('file:///tmp/demo.html')).toBe(true);
    expect(isLocalPageOrigin('https://public.example.com/page')).toBe(false);

    expect(
      isSafeFetchTarget(
        'http://127.0.0.1:8080/video.mp4',
        isLocalPageOrigin('http://127.0.0.1:8080/index.html')
      )
    ).toBe(true);
    expect(
      isSafeFetchTarget(
        'http://127.0.0.1:8080/video.mp4',
        isLocalPageOrigin('https://public.example.com/index.html')
      )
    ).toBe(false);
  });
});
