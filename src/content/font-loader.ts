import quicksandWoff2 from '@fontsource-variable/quicksand/files/quicksand-latin-wght-normal.woff2';

export const EXTOOLS_FONT_FAMILY =
  '"exToolsQuicksand", "Quicksand", system-ui, -apple-system, sans-serif';

let loadPromise: Promise<void> | null = null;

/**
 * Lazily loads the bundled Quicksand variable font directly from in-memory bytes
 * via `new FontFace(name, ArrayBuffer)` — 100% local, zero external requests,
 * zero `web_accessible_resources` fingerprinting, and immune to host-page `font-src` CSPs.
 */
export function ensureQuicksandLoaded(): void {
  if (loadPromise) return;
  if (typeof FontFace === 'undefined' || !document.fonts) return;

  loadPromise = (async () => {
    try {
      const buffer = new Uint8Array(quicksandWoff2);
      const face = new FontFace('exToolsQuicksand', buffer, {
        style: 'normal',
        weight: '300 700',
      });
      await face.load();
      document.fonts.add(face);
    } catch {
      // Gracefully fall back to system sans if FontFace fails in an exotic document
    }
  })();
}
