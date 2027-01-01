/// <reference types="node" />
import { deflateSync, inflateSync } from 'node:zlib';

import { aerialImagery, aerialTileUrl, aerialYears, isPhotographed } from '@/features/map/aerial';
import {
  clearWhite,
  decodeHeights,
  fillGaps,
  fromTerrarium,
  mayHaveLidar,
  sample,
  TILE_SIZE,
  toTerrarium,
} from '@/features/map/tile-processing';
import { toRelief } from '@/features/map/relief';

const url = (service: string, layer: string) =>
  `https://service.pdok.nl/hwh/${service}/wmts/v1_0/${layer}/EPSG:3857/{z}/{x}/{y}.jpeg`;

test('uses the published PDOK layer of each year and kind', () => {
  expect(aerialImagery('latest').tiles).toBe(url('luchtfotorgb', 'Actueel_orthoHR'));
  expect(aerialImagery('2021').tiles).toBe(url('luchtfotorgb', '2021_orthoHR'));
  expect(aerialImagery('2020')).toMatchObject({
    tiles: url('luchtfotorgb', '2020_ortho25'),
    maxZoom: 19,
  });
  expect(aerialImagery('2026', true).tiles).toBe(url('luchtfotocir', '2026_orthoHRIR'));
  expect(aerialImagery('2024', true).tiles).toBe(url('luchtfotocir', '2024_ortho25IR'));
  expect(aerialYears(true)).not.toContain('2021');
  expect(aerialYears(false).at(-1)).toBe('latest');
});

test('tells a white tile from a photo', async () => {
  const amsterdam = { latitude: 52.37, longitude: 4.9 };
  expect(aerialTileUrl(aerialImagery('latest'), amsterdam)).toContain('/14/8415/5384.jpeg');

  const reply = (bytes: number) =>
    ({ ok: true, arrayBuffer: async () => new ArrayBuffer(bytes) }) as Response;
  const fetchSpy = jest.spyOn(globalThis, 'fetch');
  fetchSpy.mockResolvedValueOnce(reply(1651)).mockResolvedValueOnce(reply(2315));

  await expect(isPhotographed('https://example.test/white')).resolves.toBe(false);
  await expect(isPhotographed('https://example.test/water')).resolves.toBe(true);
  fetchSpy.mockRestore();
});

test('cuts white and its pale fringe at the edge, but not white roofs inside', () => {
  const side = 32;
  const rgba = new Uint8ClampedArray(side * side * 4).fill(100);
  const paint = (x: number, y: number, value: number) =>
    rgba.set([value, value, value, 255], (y * side + x) * 4);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) paint(x, y, x < 4 ? 255 : 100);
    // The pale pixels the compression leaves beside the white.
    [240, 220, 190, 170].forEach((value, i) => paint(4 + i, y, value));
    // Anything further in is part of the photo.
    paint(8, y, 200);
  }
  paint(20, 20, 255);
  const alpha = (x: number, y: number) => rgba[(y * side + x) * 4 + 3];

  expect(clearWhite(rgba, side, side)).toBe(true);
  expect([0, 3, 4, 7, 8].map((x) => alpha(x, 5))).toEqual([0, 0, 0, 0, 255]);
  expect(alpha(20, 20)).toBe(255);
});

test('asks for Dutch LiDAR only where it can exist', () => {
  // Arnhem and, further south, Paris, both at zoom 14.
  expect(mayHaveLidar(14, 8460, 5394)).toBe(true);
  expect(mayHaveLidar(14, 8298, 5636)).toBe(false);
});

/** A GeoTIFF laid out like the AHN service's: deflate with the floating point predictor. */
function geotiff(width: number, height: number, values: number[]) {
  const raw = Buffer.alloc(width * height * 4);
  for (let row = 0; row < height; row++) {
    const line = raw.subarray(row * width * 4, (row + 1) * width * 4);
    for (let p = 0; p < width; p++) {
      const float = Buffer.alloc(4);
      float.writeFloatBE(values[row * width + p]);
      for (let plane = 0; plane < 4; plane++) line[plane * width + p] = float[plane];
    }
    for (let i = line.length - 1; i > 0; i--) line[i] = (line[i] - line[i - 1] + 256) % 256;
  }
  const strip = deflateSync(raw);
  const tags = [
    [256, width],
    [257, height],
    [259, 8],
    [273, 0],
    [278, height],
    [279, strip.length],
    [317, 3],
  ];
  const file = Buffer.alloc(8 + 2 + tags.length * 12 + 4 + strip.length);
  file.write('II');
  file.writeUInt16LE(42, 2);
  file.writeUInt32LE(8, 4);
  file.writeUInt16LE(tags.length, 8);
  const data = file.length - strip.length;
  tags.forEach(([tag, value], i) => {
    const at = 10 + i * 12;
    file.writeUInt16LE(tag, at);
    file.writeUInt16LE(4, at + 2);
    file.writeUInt32LE(1, at + 4);
    file.writeUInt32LE(tag === 273 ? data : value, at + 8);
  });
  strip.copy(file, data);
  return new Uint8Array(file);
}

test('reads LiDAR heights and encodes them for the map', async () => {
  const noData = 3.4028234663852886e38;
  const tiff = geotiff(2, 2, [1.5, noData, -4.25, 12]);
  const heights = await decodeHeights(tiff, async (d) => new Uint8Array(inflateSync(d)));

  expect(fillGaps(heights!, 2)).toBe(true);
  expect([...heights!]).toEqual([1.5, 1.5, -4.25, 12]);
  expect([...fromTerrarium(toTerrarium(heights!, 2))]).toEqual([3, 3, -8.5, 24]);
  // Nothing measured at all, as abroad: the caller falls back to coarser terrain.
  expect(fillGaps(new Float32Array([noData, noData, noData, noData]), 2)).toBe(false);
});

test('upsamples part of a coarser terrain tile', () => {
  const coarse = new Float32Array([0, 10, 20, 30]);
  const part = sample(coarse, 2, 0.5, 0, 0.5);

  expect(part).toHaveLength(TILE_SIZE * TILE_SIZE);
  // The corner sits halfway between two coarse pixels.
  expect(part[0]).toBeCloseTo(5, 0);
  expect(part[part.length - 1]).toBeCloseTo(20, 0);
});

test('draws no relief when it is off', () => {
  expect(toRelief('off', 'normal', false)).toBeNull();
  expect(toRelief('surface', 'strong', true)).toMatchObject({ model: 'dsm', only: true });
});
