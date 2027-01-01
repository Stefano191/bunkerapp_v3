/** The aerial photos and shaded relief the phone map draws over its basemap. */
import { Layer, RasterDEMSource, RasterSource } from '@maplibre/maplibre-react-native';
import { useEffect, useState } from 'react';

import { AERIAL_ATTRIBUTION, AERIAL_MIN_ZOOM, type AerialImagery } from './aerial';
import {
  hillshadePaint,
  LIDAR_FROM_ZOOM,
  LIDAR_MAX_ZOOM,
  RELIEF_ATTRIBUTION,
  RELIEF_BACKGROUND,
  TERRAIN_MAX_ZOOM,
  TERRAIN_TILES,
  useReliefView,
  type Relief,
} from './relief';
import { CAN_PROCESS_TILES, lidarTiles, photoTiles } from './tiles';

/** The first relief layer, which the photos go beneath. */
export const reliefStart = (relief: Relief) => (relief.only ? 'relief-base' : 'relief-far-layer');

/** How long the previous photos stay under the new ones while those load. */
const LINGER_MS = 1500;

export function AerialLayers({
  aerial,
  beforeId,
}: {
  aerial: AerialImagery | null;
  beforeId: string;
}) {
  const [shown, setShown] = useState(aerial ? [aerial] : []);
  if (aerial?.key !== shown.at(-1)?.key) {
    setShown(aerial ? [...shown.filter((s) => s.key !== aerial.key).slice(-1), aerial] : []);
  }
  useEffect(() => {
    if (shown.length < 2) return;
    const timer = setTimeout(() => setShown((current) => current.slice(-1)), LINGER_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  // Keyed by year: a native raster source does not take new tile addresses.
  return shown.map(({ key, tiles, maxZoom }) => (
    <RasterSource
      key={key}
      id={`aerial-${key}`}
      tiles={[photoTiles(tiles)]}
      tileSize={256}
      minzoom={AERIAL_MIN_ZOOM}
      maxzoom={maxZoom}
      attribution={AERIAL_ATTRIBUTION}>
      <Layer id={`aerial-layer-${key}`} type="raster" beforeId={beforeId} />
    </RasterSource>
  ));
}

export function ReliefLayers({ relief, beforeId }: { relief: Relief; beforeId: string }) {
  const { direction } = useReliefView();
  // The native library only accepts the light direction as a list, and crashes otherwise.
  const paint = {
    ...hillshadePaint(relief, direction),
    'hillshade-illumination-direction': [direction],
  };

  return (
    <>
      <RasterDEMSource
        id="relief-far"
        tiles={[TERRAIN_TILES]}
        encoding="terrarium"
        tileSize={512}
        maxzoom={TERRAIN_MAX_ZOOM}
        attribution={RELIEF_ATTRIBUTION}>
        <Layer
          id="relief-far-layer"
          type="hillshade"
          maxzoom={CAN_PROCESS_TILES ? LIDAR_FROM_ZOOM : 24}
          paint={paint}
          beforeId={beforeId}
        />
      </RasterDEMSource>
      {CAN_PROCESS_TILES && (
        <RasterDEMSource
          key={relief.model}
          id={`relief-${relief.model}`}
          tiles={[lidarTiles(relief.model)]}
          encoding="terrarium"
          tileSize={256}
          minzoom={LIDAR_FROM_ZOOM + 1}
          maxzoom={LIDAR_MAX_ZOOM}>
          <Layer
            id={`relief-${relief.model}-layer`}
            type="hillshade"
            minzoom={LIDAR_FROM_ZOOM}
            paint={paint}
            beforeId={beforeId}
          />
        </RasterDEMSource>
      )}
      {relief.only && (
        <Layer
          id="relief-base"
          type="background"
          paint={{ 'background-color': RELIEF_BACKGROUND }}
          beforeId="relief-far-layer"
        />
      )}
    </>
  );
}