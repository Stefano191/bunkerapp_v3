/** The basemap's buildings at their own height, for the tilted view. */
import type { LayerSpecification } from 'maplibre-gl';

export const BUILDINGS_LAYER = 'buildings-3d';
export const TILT_DEGREES = 60;

type BasemapLayer = { source?: unknown; 'source-layer'?: unknown };

/** `null` when the basemap has no vector data to take buildings from. */
export function buildingsLayer(basemap: readonly object[]): LayerSpecification | null {
  // The roads come from the same tiles as the buildings (Mapbox, then OpenMapTiles names).
  const roads = (basemap as readonly BasemapLayer[]).find(
    (layer) => layer['source-layer'] === 'road' || layer['source-layer'] === 'transportation',
  );
  if (!roads) return null;
  return {
    id: BUILDINGS_LAYER,
    type: 'fill-extrusion',
    source: roads.source as string,
    'source-layer': 'building',
    minzoom: 14,
    filter: ['!=', ['get', 'extrude'], 'false'],
    paint: {
      'fill-extrusion-color': '#d6cfc2',
      'fill-extrusion-height': ['coalesce', ['get', 'height'], ['get', 'render_height'], 3],
      'fill-extrusion-base': ['coalesce', ['get', 'min_height'], ['get', 'render_min_height'], 0],
      'fill-extrusion-opacity': 0.85,
    },
  };
}
