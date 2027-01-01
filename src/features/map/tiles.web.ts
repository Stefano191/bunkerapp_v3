import { addProtocol } from 'maplibre-gl';

import {
  BLANK_TILE_BYTES,
  clearWhite,
  decodeHeights,
  fillGaps,
  fromTerrarium,
  lidarUrl,
  mayHaveLidar,
  sample,
  TILE_SIZE,
  toTerrarium,
} from './tile-processing';

const TERRAIN = 'https://tiles.mapterhorn.com';
const LIDAR_MIN_ZOOM = 15;
const LIDAR_EXAGGERATION = 2;

export const CAN_PROCESS_TILES = true;

export const photoTiles = (url: string) => url.replace(/^https:/, 'hwt-photo:');

export const lidarTiles = (model: string) => `hwt-relief://${model}/{z}/{x}/{y}`;

export function installTiles() {}

// Heights must not be altered by colour management.
const EXACT: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };

function pixelsOf(bitmap: ImageBitmap) {
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(bitmap, 0, 0);
  return context.getImageData(0, 0, bitmap.width, bitmap.height);
}

const toBitmap = (
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options?: ImageBitmapOptions,
) => createImageBitmap(new ImageData(new Uint8ClampedArray(rgba), width, height), options);

addProtocol('hwt-photo', async ({ url }, { signal }) => {
  const response = await fetch(url.replace(/^hwt-photo:/, 'https:'), { signal });
  if (!response.ok) throw new Error(`PDOK answered ${response.status}`);
  const blob = await response.blob();
  if (blob.size <= BLANK_TILE_BYTES) {
    return { data: await toBitmap(new Uint8ClampedArray(4), 1, 1) };
  }
  const bitmap = await createImageBitmap(blob);
  const image = pixelsOf(bitmap);
  if (!clearWhite(image.data, image.width, image.height)) return { data: bitmap };
  bitmap.close();
  return { data: await createImageBitmap(image) };
});

const inflate = async (data: Uint8Array) => {
  const stream = new Blob([data.slice()]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
};

async function lidar(model: string, z: number, x: number, y: number, signal: AbortSignal) {
  const response = await fetch(lidarUrl(model, z, x, y), { signal });
  if (!response.ok) return null;
  const heights = await decodeHeights(new Uint8Array(await response.arrayBuffer()), inflate);
  return heights && fillGaps(heights) ? heights : null;
}

/** The matching part of the coarser worldwide Mapterhorn terrain. */
async function terrain(z: number, x: number, y: number, signal: AbortSignal) {
  for (const level of new Set([Math.min(z - 1, 16), 14])) {
    if (level < 0 || level >= z) continue;
    const scale = 2 ** (z - level);
    const response = await fetch(
      `${TERRAIN}/${level}/${Math.floor(x / scale)}/${Math.floor(y / scale)}.webp`,
      { signal },
    );
    if (!response.ok) continue;
    const source = pixelsOf(await createImageBitmap(await response.blob(), EXACT));
    return sample(
      fromTerrarium(source.data),
      source.width,
      (x % scale) / scale,
      (y % scale) / scale,
      1 / scale,
    );
  }
  return null;
}

addProtocol('hwt-relief', async ({ url }, { signal }) => {
  const [model, z, x, y] = url.replace('hwt-relief://', '').split('/');
  const [zoom, column, row] = [z, x, y].map(Number);
  const fine =
    zoom >= LIDAR_MIN_ZOOM && mayHaveLidar(zoom, column, row)
      ? await lidar(model, zoom, column, row, signal).catch((error: unknown) => {
          if (signal.aborted) throw error;
          return null;
        })
      : null;
  const heights = fine ?? (await terrain(zoom, column, row, signal));
  if (!heights) throw new Error('No heights here');
  const rgba = toTerrarium(heights, fine ? LIDAR_EXAGGERATION : 1);
  return { data: await toBitmap(rgba, TILE_SIZE, TILE_SIZE, EXACT) };
});
