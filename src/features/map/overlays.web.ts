/** The aerial photos and shaded relief the web map draws over its basemap. */
import type { Map as MapLibreMap } from 'maplibre-gl';

import {
  AERIAL_ATTRIBUTION,
  AERIAL_BOUNDS,
  AERIAL_MIN_ZOOM,
  type AerialImagery,
} from './aerial';
import { BUILDINGS_LAYER, buildingsLayer, TILT_DEGREES } from './buildings';
import { userLayers } from './layers';
import {
  hillshadePaint,
  LIDAR_FROM_ZOOM,
  LIDAR_MAX_ZOOM,
  RELIEF_ATTRIBUTION,
  RELIEF_BACKGROUND,
  reliefView,
  TERRAIN_MAX_ZOOM,
  TERRAIN_TILES,
  type Relief,
} from './relief';
import { lidarTiles, photoTiles } from './tiles';

const RELIEF_LAYERS = ['relief-base', 'relief-far', 'relief-near'];

/** Beneath the basemap's labels, or else beneath the first layer of our own. */
function beneathLabels(map: MapLibreMap, placeLayers: Record<string, unknown>[]) {
  const ours = new Set([...placeLayers.map((layer) => layer.id), userLayers[0].id]);
  return map.getStyle().layers.find((layer) => layer.type === 'symbol' || ours.has(layer.id))?.id;
}

const wanted = new WeakMap<MapLibreMap, string | null>();

function removeOtherAerials(map: MapLibreMap) {
  if (!map.style) return;
  for (const { id } of map.getStyle()?.layers ?? []) {
    if (!id.startsWith('aerial-') || id === wanted.get(map)) continue;
    map.removeLayer(id);
    map.removeSource(id);
  }
}

/** Swaps the photos in place, keeping the previous ones until the new have arrived. */
export function showAerial(
  map: MapLibreMap,
  aerial: AerialImagery | null,
  placeLayers: Record<string, unknown>[],
) {
  const id = aerial && `aerial-${aerial.key}`;
  wanted.set(map, id);
  if (!aerial || !id) return removeOtherAerials(map);
  const above =
    RELIEF_LAYERS.find((layer) => map.getLayer(layer)) ?? beneathLabels(map, placeLayers);
  if (map.getLayer(id)) {
    map.moveLayer(id, above);
  } else {
    map.addSource(id, {
      type: 'raster',
      tiles: [photoTiles(aerial.tiles)],
      tileSize: 256,
      bounds: AERIAL_BOUNDS,
      minzoom: AERIAL_MIN_ZOOM,
      maxzoom: aerial.maxZoom,
      attribution: AERIAL_ATTRIBUTION,
    });
    map.addLayer({ id, type: 'raster', source: id }, above);
  }
  map.once('idle', () => removeOtherAerials(map));
  setTimeout(() => removeOtherAerials(map), 2500);
}

export function showRelief(
  map: MapLibreMap,
  relief: Relief | null,
  placeLayers: Record<string, unknown>[],
) {
  for (const id of RELIEF_LAYERS) if (map.getLayer(id)) map.removeLayer(id);
  if (!relief) return;
  if (!map.getSource('relief-far')) {
    map.addSource('relief-far', {
      type: 'raster-dem',
      tiles: [TERRAIN_TILES],
      encoding: 'terrarium',
      tileSize: 512,
      maxzoom: TERRAIN_MAX_ZOOM,
      attribution: RELIEF_ATTRIBUTION,
    });
  }
  const near = `relief-${relief.model}`;
  if (!map.getSource(near)) {
    map.addSource(near, {
      type: 'raster-dem',
      tiles: [lidarTiles(relief.model)],
      encoding: 'terrarium',
      tileSize: 256,
      minzoom: LIDAR_FROM_ZOOM + 1,
      maxzoom: LIDAR_MAX_ZOOM,
    });
  }
  const above = beneathLabels(map, placeLayers);
  if (relief.only) {
    map.addLayer(
      { id: 'relief-base', type: 'background', paint: { 'background-color': RELIEF_BACKGROUND } },
      above,
    );
  }
  const paint = hillshadePaint(relief, reliefView.get().direction);
  map.addLayer(
    { id: 'relief-far', type: 'hillshade', source: 'relief-far', maxzoom: LIDAR_FROM_ZOOM, paint },
    above,
  );
  map.addLayer(
    { id: 'relief-near', type: 'hillshade', source: near, minzoom: LIDAR_FROM_ZOOM, paint },
    above,
  );
}

export function turnLight(map: MapLibreMap, direction: number) {
  for (const id of ['relief-far', 'relief-near']) {
    if (map.getLayer(id)) map.setPaintProperty(id, 'hillshade-illumination-direction', direction);
  }
}

/**
 * Raises the terrain and the buildings and leans the view, or lays it flat again.
 * Buildings go above the basemap, and so above photos added later, but below the places.
 */
export function tiltMap(
  map: MapLibreMap,
  tilted: boolean,
  placeLayers: Record<string, unknown>[],
) {
  if (tilted) {
    const places = [...placeLayers.map((layer) => layer.id as string), userLayers[0].id];
    const buildings = buildingsLayer(map.getStyle().layers);
    if (buildings && !map.getLayer(BUILDINGS_LAYER)) {
      map.addLayer(
        buildings,
        places.find((id) => map.getLayer(id)),
      );
    }
    if (!map.getSource('relief-terrain')) {
      map.addSource('relief-terrain', {
        type: 'raster-dem',
        tiles: [TERRAIN_TILES],
        encoding: 'terrarium',
        tileSize: 512,
        maxzoom: TERRAIN_MAX_ZOOM,
      });
    }
    // True to life: heights are not stretched.
    map.setTerrain({ source: 'relief-terrain', exaggeration: 1 });
    map.easeTo({ pitch: TILT_DEGREES, duration: 900 });
  } else if (map.getTerrain()) {
    if (map.getLayer(BUILDINGS_LAYER)) map.removeLayer(BUILDINGS_LAYER);
    map.setTerrain(null);
    map.easeTo({ pitch: 0, duration: 600 });
  }
}
