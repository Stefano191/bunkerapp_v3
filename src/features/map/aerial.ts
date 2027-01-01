/**
 * Dutch aerial photographs from PDOK, published by Beeldmateriaal under CC BY 4.0.
 * Layer names and tile matrices are checked against the WMTS capabilities; see
 * docs/aerial-imagery.md.
 */
import { env } from '@/config/env';
import type { Coordinates } from '@/domain/location';

import { BLANK_TILE_BYTES } from './tile-processing';

const SERVICE = 'https://service.pdok.nl/hwh';

/** Newest first. `latest` is PDOK's name for its newest nationwide mosaic. */
export const AERIAL_IDS = [
  'latest',
  '2026',
  '2025',
  '2024',
  '2023',
  '2022',
  '2021',
  '2020',
  '2019',
  '2018',
  '2017',
  '2016',
] as const;
export type AerialId = (typeof AERIAL_IDS)[number];

/** PDOK published no infrared photos of 2021. */
export const hasInfrared = (id: AerialId) => id !== '2021';

/** The choices for a kind of photo, oldest first and ending with the latest. */
export const aerialYears = (infrared: boolean) =>
  AERIAL_IDS.filter((id) => !infrared || hasInfrared(id)).reverse();

export type AerialImagery = {
  /** Distinct per year and kind of photo. */
  key: string;
  /** Web Mercator template; PDOK's column and row are the usual x and y. */
  tiles: string;
  maxZoom: number;
};

/** The first year of each kind published at 8 cm or finer; earlier ones are 25 cm. */
const SHARP_FROM = { colour: 2021, infrared: 2025 };

export function aerialImagery(id: AerialId, infrared = false): AerialImagery {
  const kind = infrared && hasInfrared(id) ? 'infrared' : 'colour';
  const sharp = id === 'latest' || Number(id) >= SHARP_FROM[kind];
  const name = id === 'latest' ? 'Actueel' : id;
  const layer = `${name}_${sharp ? 'orthoHR' : 'ortho25'}${kind === 'infrared' ? 'IR' : ''}`;
  const service = kind === 'infrared' ? 'luchtfotocir' : 'luchtfotorgb';
  return {
    key: `${id}-${kind}`,
    tiles: `${SERVICE}/${service}/wmts/v1_0/${layer}/EPSG:3857/{z}/{x}/{y}.jpeg`,
    maxZoom: sharp ? 20 : 19,
  };
}

/** West, south, east, north of the photographed area, as the service states it. */
export const AERIAL_BOUNDS: [number, number, number, number] = [3.17, 50.57, 7.49, 53.64];
/** Further out, the Netherlands is too small for the photos to add anything. */
export const AERIAL_MIN_ZOOM = 6;

export const AERIAL_ATTRIBUTION =
  '<a href="https://www.beeldmateriaal.nl">© Beeldmateriaal.nl</a> <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>';

export function insideAerialBounds({ latitude, longitude }: Coordinates) {
  const [west, south, east, north] = AERIAL_BOUNDS;
  return longitude >= west && longitude <= east && latitude >= south && latitude <= north;
}

/** About 1.5 km across: fine enough to tell whether a spot was photographed. */
const PROBE_ZOOM = 14;

/** The address of the tile under a spot. */
export function aerialTileUrl({ tiles }: AerialImagery, { latitude, longitude }: Coordinates) {
  const size = 2 ** PROBE_ZOOM;
  const x = Math.floor(((longitude + 180) / 360) * size);
  const y = Math.floor(
    ((1 - Math.asinh(Math.tan((latitude * Math.PI) / 180)) / Math.PI) / 2) * size,
  );
  return tiles
    .replace('{z}', String(PROBE_ZOOM))
    .replace('{x}', String(x))
    .replace('{y}', String(y));
}

/**
 * Whether PDOK answers with a photo rather than the plain white it draws elsewhere.
 * Also tells whether the service is reachable at all.
 */
export async function isPhotographed(url: string): Promise<boolean> {
  // PDOK asks for a referer. Browsers set their own and ignore this one.
  const response = await fetch(url, { headers: { Referer: `${env.apiUrl}/` } });
  if (!response.ok) throw new Error(`PDOK answered ${response.status}`);
  return (await response.arrayBuffer()).byteLength > BLANK_TILE_BYTES;
}
