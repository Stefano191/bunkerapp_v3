/**
 * Colour matrices for the adjustments and filters: 4×5, row by row, with the
 * fifth column an offset on the 0 to 1 scale of each channel.
 */
import type { EditState, FilterId } from './state';

export type Matrix = number[];

export const IDENTITY: Matrix = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];

/** The matrix that applies `first`, then `second`. */
export function chain(first: Matrix, second: Matrix): Matrix {
  const result = new Array<number>(20).fill(0);
  for (let row = 0; row < 4; row++) {
    for (let column = 0; column < 5; column++) {
      let value = column === 4 ? second[row * 5 + 4] : 0;
      for (let i = 0; i < 4; i++) value += second[row * 5 + i] * first[i * 5 + column];
      result[row * 5 + column] = value;
    }
  }
  return result;
}

// Perceived brightness of red, green and blue.
const LUMA = [0.2126, 0.7152, 0.0722];

const scaled = (red: number, green: number, blue: number, offset = 0): Matrix => [
  red, 0, 0, 0, offset,
  0, green, 0, 0, offset,
  0, 0, blue, 0, offset,
  0, 0, 0, 1, 0,
];

export function saturation(amount: number): Matrix {
  const keep = 1 + amount;
  const row = (own: number) => [
    ...LUMA.map((weight, i) => weight * (1 - keep) + (i === own ? keep : 0)),
    0,
    0,
  ];
  return [...row(0), ...row(1), ...row(2), 0, 0, 0, 1, 0];
}

export function contrast(amount: number): Matrix {
  const factor = 1 + amount * (amount >= 0 ? 0.8 : 0.6);
  return scaled(factor, factor, factor, 0.5 * (1 - factor));
}

const brightness = (amount: number): Matrix =>
  scaled(1 + amount * 0.1, 1 + amount * 0.1, 1 + amount * 0.1, amount * 0.22);

const warmth = (amount: number): Matrix =>
  scaled(1 + amount * 0.18, 1 + amount * 0.02, 1 - amount * 0.22);

const mix = (matrix: Matrix, amount: number): Matrix =>
  matrix.map((value, i) => IDENTITY[i] + (value - IDENTITY[i]) * amount);

const SEPIA: Matrix = [
  0.393, 0.769, 0.189, 0, 0,
  0.349, 0.686, 0.168, 0, 0,
  0.272, 0.534, 0.131, 0, 0,
  0, 0, 0, 1, 0,
];

export const FILTERS: Record<FilterId, Matrix> = {
  none: IDENTITY,
  vivid: chain(saturation(0.35), contrast(0.15)),
  warm: chain(saturation(0.08), warmth(0.6)),
  cool: chain(saturation(0.05), warmth(-0.6)),
  matte: chain(contrast(-0.3), scaled(0.98, 0.98, 0.98, 0.05)),
  mono: chain(saturation(-1), contrast(0.08)),
  noir: chain(chain(saturation(-1), contrast(0.45)), brightness(-0.25)),
  sepia: SEPIA,
  // A faded print: half toned, lifted shadows, soft highlights.
  vintage: chain(mix(SEPIA, 0.55), [
    0.86, 0, 0, 0, 0.08,
    0, 0.84, 0, 0, 0.06,
    0, 0, 0.78, 0, 0.06,
    0, 0, 0, 1, 0,
  ]),
};

/** The colour change of an edit, or null when colours stay as they are. */
export function colorMatrix({ adjust, filter, strength }: EditState): Matrix | null {
  const { brightness: light, contrast: punch, saturation: colour, warmth: tone } = adjust;
  if ((filter === 'none' || strength === 0) && !light && !punch && !colour && !tone) return null;
  const adjusted = chain(chain(saturation(colour), warmth(tone)), chain(contrast(punch), brightness(light)));
  return chain(mix(FILTERS[filter], strength), adjusted);
}

/** How dark the corners become, 0 to 1. */
export function vignetteAmount({ adjust, filter, strength }: EditState): number {
  const own = filter === 'vintage' ? 0.5 * strength : 0;
  return Math.min(1, Math.max(0, adjust.vignette) + own);
}
