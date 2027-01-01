/**
 * Browsers need CanvasKit (Skia compiled to WebAssembly) before the editor can be
 * imported. Both are fetched the first time a photo is edited.
 * public/canvaskit.wasm is copied there by scripts/copy-canvaskit.js.
 */
let canvasKit: Promise<void> | undefined;

export async function loadEditor() {
  canvasKit ??= import('@shopify/react-native-skia/lib/module/web').then(({ LoadSkiaWeb }) =>
    LoadSkiaWeb({ locateFile: () => new URL('canvaskit.wasm', document.baseURI).href }),
  );
  try {
    await canvasKit;
  } catch (error) {
    canvasKit = undefined;
    throw error;
  }
  return import('./editor');
}
