// React Native Skia needs CanvasKit in browsers. Serve it from public/ so it is only
// fetched when the photo editor opens (see src/features/photos/editor/load.web.ts).
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const source = require.resolve('canvaskit-wasm/bin/full/canvaskit.wasm', { paths: [root] });
const target = path.join(root, 'public', 'canvaskit.wasm');

fs.mkdirSync(path.dirname(target), { recursive: true });
fs.copyFileSync(source, target);
