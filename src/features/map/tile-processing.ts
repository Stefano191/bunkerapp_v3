/**
 * Processing the web map applies to tiles, mirrored for Android in
 * modules/map-tiles (TileInterceptor.kt). Keep the two in step.
 */

export const TILE_SIZE = 256;
const ORIGIN = 20037508.342789244;

/** PDOK's answer for a spot without a photo is a plain white tile of 1651 bytes. */
export const BLANK_TILE_BYTES = 1700;

const SEED = 254;
const GROW = 250;
const FRINGE = 160;
const FRINGE_WIDTH = 4;
const MIN_WHITE = 64;

const whiteness = (rgba: Uint8ClampedArray, i: number) =>
  Math.min(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);

/**
 * Makes white that reaches the tile edge transparent, which is how PDOK draws
 * "no photo". Returns whether anything changed.
 */
export function clearWhite(rgba: Uint8ClampedArray, width: number, height: number): boolean {
  const count = width * height;
  const cleared = new Uint8Array(count);
  const queue = new Int32Array(count);
  let size = 0;
  const visit = (i: number, least: number) => {
    if (!cleared[i] && whiteness(rgba, i) >= least) {
      cleared[i] = 1;
      queue[size++] = i;
    }
  };
  for (let x = 0; x < width; x++) {
    visit(x, SEED);
    visit((height - 1) * width + x, SEED);
  }
  for (let y = 0; y < height; y++) {
    visit(y * width, SEED);
    visit(y * width + width - 1, SEED);
  }
  for (let head = 0; head < size; head++) {
    const i = queue[head];
    if (i % width > 0) visit(i - 1, GROW);
    if (i % width < width - 1) visit(i + 1, GROW);
    if (i >= width) visit(i - width, GROW);
    if (i < count - width) visit(i + width, GROW);
  }
  if (size < MIN_WHITE) return false;
  // The compression leaves a pale fringe along the border, a few pixels wide.
  for (let ring = 0, start = 0; ring < FRINGE_WIDTH; ring++) {
    const end = size;
    for (let n = start; n < end; n++) {
      const i = queue[n];
      if (i % width > 0) visit(i - 1, FRINGE);
      if (i % width < width - 1) visit(i + 1, FRINGE);
      if (i >= width) visit(i - width, FRINGE);
      if (i < count - width) visit(i + width, FRINGE);
    }
    start = end;
  }
  for (let n = 0; n < size; n++) rgba[queue[n] * 4 + 3] = 0;
  return true;
}

/** Whether a tile touches the area AHN has measured, roughly the Netherlands. */
export function mayHaveLidar(z: number, x: number, y: number): boolean {
  const size = 2 ** z;
  const longitude = (column: number) => (column / size) * 360 - 180;
  const latitude = (row: number) =>
    (Math.atan(Math.sinh(Math.PI * (1 - (2 * row) / size))) * 180) / Math.PI;
  return (
    longitude(x + 1) > 3.2 &&
    longitude(x) < 7.3 &&
    latitude(y) > 50.7 &&
    latitude(y + 1) < 53.6
  );
}

/** Heights at half a metre from PDOK's AHN coverage service. */
export function lidarUrl(model: string, z: number, x: number, y: number) {
  const span = (2 * ORIGIN) / 2 ** z;
  const west = -ORIGIN + x * span;
  const north = ORIGIN - y * span;
  const crs = 'http://www.opengis.net/def/crs/EPSG/0/3857';
  return (
    'https://service.pdok.nl/rws/ahn/wcs/v1_0?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage' +
    `&COVERAGEID=${model}_05m&FORMAT=image/tiff&SUBSETTINGCRS=${crs}&OUTPUTCRS=${crs}` +
    `&SUBSET=x(${west},${west + span})&SUBSET=y(${north - span},${north})` +
    `&SCALESIZE=x(${TILE_SIZE}),y(${TILE_SIZE})`
  );
}

/** Reads the single-band float GeoTIFF the service returns (deflate, predictor 3). */
export async function decodeHeights(
  tiff: Uint8Array,
  inflate: (data: Uint8Array) => Promise<Uint8Array>,
): Promise<Float32Array | null> {
  if (tiff.length < 8 || tiff[0] !== 0x49) return null;
  const data = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const directory = data.getUint32(4, true);
  const tags = new Map<number, number[]>();
  const entries = data.getUint16(directory, true);
  for (let entry = 0; entry < entries; entry++) {
    const at = directory + 2 + entry * 12;
    const type = data.getUint16(at + 2, true);
    if (type !== 3 && type !== 4) continue;
    const count = data.getUint32(at + 4, true);
    const bytes = type === 3 ? 2 : 4;
    const start = count * bytes <= 4 ? at + 8 : data.getUint32(at + 8, true);
    tags.set(
      data.getUint16(at, true),
      Array.from({ length: count }, (_, i) =>
        type === 3 ? data.getUint16(start + i * 2, true) : data.getUint32(start + i * 4, true),
      ),
    );
  }
  const width = tags.get(256)?.[0];
  const height = tags.get(257)?.[0];
  const offsets = tags.get(273);
  const counts = tags.get(279);
  if (!width || !height || !offsets || !counts) return null;
  if (tags.get(259)?.[0] !== 8 || tags.get(317)?.[0] !== 3) return null;
  const rowsPerStrip = tags.get(278)?.[0] ?? height;
  const heights = new Float32Array(width * height);
  const rowBytes = width * 4;
  const float = new DataView(new ArrayBuffer(4));
  const strips = await Promise.all(
    offsets.map((offset, i) => inflate(tiff.subarray(offset, offset + counts[i]))),
  );
  strips.forEach((raw, strip) => {
    const first = strip * rowsPerStrip;
    const rows = Math.min(rowsPerStrip, height - first);
    for (let row = 0; row < rows; row++) {
      const start = row * rowBytes;
      for (let i = start + 1; i < start + rowBytes; i++) raw[i] = (raw[i] + raw[i - 1]) & 0xff;
      for (let p = 0; p < width; p++) {
        for (let plane = 0; plane < 4; plane++) {
          float.setUint8(plane, raw[start + plane * width + p]);
        }
        heights[(first + row) * width + p] = float.getFloat32(0, false);
      }
    }
  });
  return heights;
}

const valid = (h: number) => h > -1000 && h < 10000;

/**
 * Fills holes (water, and buildings in the ground model) from neighbours.
 * `false` when there is nothing to fill them from: abroad and at sea.
 */
export function fillGaps(heights: Float32Array, side = TILE_SIZE): boolean {
  if (!heights.some(valid)) return false;
  const sweep = (start: number, step: number) => {
    let last = NaN;
    for (let n = 0; n < side; n++) {
      const i = start + n * step;
      if (valid(heights[i])) last = heights[i];
      else if (!Number.isNaN(last)) heights[i] = last;
    }
  };
  for (let row = 0; row < side; row++) {
    sweep(row * side, 1);
    sweep(row * side + side - 1, -1);
  }
  for (let column = 0; column < side; column++) {
    sweep(column, side);
    sweep((side - 1) * side + column, -side);
  }
  return true;
}

/** Bilinear resampling of the square at (`left`, `top`), `part` wide, as fractions. */
export function sample(
  values: Float32Array,
  side: number,
  left: number,
  top: number,
  part: number,
): Float32Array {
  const step = (part * side) / TILE_SIZE;
  const clamp = (v: number) => Math.min(Math.max(v, 0), side - 1);
  return Float32Array.from({ length: TILE_SIZE * TILE_SIZE }, (_, i) => {
    const sx = clamp(left * side + ((i % TILE_SIZE) + 0.5) * step - 0.5);
    const sy = clamp(top * side + (Math.floor(i / TILE_SIZE) + 0.5) * step - 0.5);
    const x0 = Math.floor(sx);
    const y0 = Math.floor(sy);
    const x1 = Math.min(x0 + 1, side - 1);
    const y1 = Math.min(y0 + 1, side - 1);
    const fx = sx - x0;
    const upper = values[y0 * side + x0] * (1 - fx) + values[y0 * side + x1] * fx;
    const lower = values[y1 * side + x0] * (1 - fx) + values[y1 * side + x1] * fx;
    return upper + (lower - upper) * (sy - y0);
  });
}

export function fromTerrarium(rgba: Uint8ClampedArray): Float32Array {
  return Float32Array.from(
    { length: rgba.length / 4 },
    (_, i) => rgba[i * 4] * 256 + rgba[i * 4 + 1] + rgba[i * 4 + 2] / 256 - 32768,
  );
}

/** Opaque terrarium pixels, with the heights optionally stretched. */
export function toTerrarium(heights: Float32Array, exaggeration = 1): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(heights.length * 4);
  for (let i = 0; i < heights.length; i++) {
    const value = heights[i] * exaggeration + 32768;
    const whole = Math.floor(value);
    rgba[i * 4] = whole >> 8;
    rgba[i * 4 + 1] = whole & 0xff;
    rgba[i * 4 + 2] = Math.floor((value - whole) * 256);
    rgba[i * 4 + 3] = 255;
  }
  return rgba;
}
