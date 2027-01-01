import type { StyleSpecification } from 'maplibre-gl';

import { i18n } from '@/i18n/instance';

import { AERIAL_BOUNDS, aerialImagery } from './aerial';

type Source = StyleSpecification['sources'][string];

/**
 * Openly licensed imagery only. Google and similar tiles may not be used outside
 * their own SDKs. PDOK covers the Netherlands in high resolution; EOX is a coarse
 * worldwide fallback.
 */
const IMAGERY: Record<string, Source> = {
  'imagery-world': {
    type: 'raster',
    tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg'],
    tileSize: 256,
    maxzoom: 14,
    attribution:
      '<a href="https://cloudless.eox.at">EOxCloudless</a> by EOX (modified Copernicus Sentinel data 2016 &amp; 2017)',
  },
  'imagery-nl': {
    type: 'raster',
    tiles: [aerialImagery('latest').tiles],
    tileSize: 256,
    bounds: AERIAL_BOUNDS,
    minzoom: 11,
    maxzoom: 19,
  },
};

/** Imagery with the basemap's labels on top (a "hybrid" view). */
export function toSatelliteStyle(base: StyleSpecification | null, glyphs: string): StyleSpecification {
  const labels = base?.layers.filter((layer) => layer.type === 'symbol') ?? [];
  const aerial = {
    ...IMAGERY['imagery-nl'],
    attribution: i18n.t('app.map.aerialAttribution', {
      name: 'Beeldmateriaal Nederland / PDOK (CC BY 4.0)',
    }),
  } as Source;
  return {
    ...(base ?? { version: 8, glyphs }),
    sources: { ...base?.sources, ...IMAGERY, 'imagery-nl': aerial },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#0b1620' } },
      { id: 'imagery-world', type: 'raster', source: 'imagery-world' },
      { id: 'imagery-nl', type: 'raster', source: 'imagery-nl', minzoom: 11 },
      ...labels,
    ],
  };
}
