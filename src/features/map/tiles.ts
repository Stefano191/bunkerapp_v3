import { requireOptionalNativeModule } from 'expo';

import { env } from '@/config/env';

// modules/map-tiles; Android only, so far.
const MapTiles = requireOptionalNativeModule<{ install: (referer: string) => Promise<void> }>(
  'MapTiles',
);

/** Whether white surroundings can be cut from photos, and LiDAR heights drawn. */
export const CAN_PROCESS_TILES = MapTiles !== null;

export const photoTiles = (url: string) => url;

export const lidarTiles = (model: string) => `https://relief.invalid/${model}/{z}/{x}/{y}.png`;

/** Call after a request header has been registered with the map. */
export function installTiles() {
  MapTiles?.install(`${env.apiUrl}/`).catch(() => undefined);
}
