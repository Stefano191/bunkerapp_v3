// MapLibre GL JS v6 runs its tile parsing in a module worker loaded by URL, which
// Metro does not emit. Serve it from public/ instead (see location-map.web.tsx).
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const source = require.resolve('maplibre-gl/dist/maplibre-gl-worker.mjs', { paths: [root] });
const target = path.join(root, 'public', 'maplibre-gl-worker.mjs');

fs.mkdirSync(path.dirname(target), { recursive: true });
fs.copyFileSync(source, target);
