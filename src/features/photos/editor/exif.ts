/**
 * The EXIF orientation of JPEGs. Decoders differ in whether they apply it, so the
 * tag is read and then reset in a copy, and the turning is done by the editor.
 */
import type { Orientation } from './geometry';

/** How each EXIF value says the stored pixels must be shown. */
export const ORIENTATIONS: Record<number, Orientation> = {
  1: { flip: false, turns: 0 },
  2: { flip: true, turns: 0 },
  3: { flip: false, turns: 2 },
  4: { flip: true, turns: 2 },
  5: { flip: true, turns: 3 },
  6: { flip: false, turns: 1 },
  7: { flip: true, turns: 1 },
  8: { flip: false, turns: 3 },
};

type Tag = { value: number; offset: number; little: boolean };

function findTag(bytes: Uint8Array): Tag | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let at = 2;
  while (at + 4 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1];
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    // Image data starts here; metadata always comes before it.
    if (marker === 0xda || marker === 0xd9) return null;
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    const exif =
      marker === 0xe1 && String.fromCharCode(...bytes.subarray(at + 4, at + 8)) === 'Exif';
    if (exif) return readTiff(bytes, at + 10, at + 2 + length);
    at += 2 + length;
  }
  return null;
}

function readTiff(bytes: Uint8Array, start: number, end: number): Tag | null {
  const little = bytes[start] === 0x49;
  const short = (i: number) =>
    little ? bytes[i] | (bytes[i + 1] << 8) : (bytes[i] << 8) | bytes[i + 1];
  const long = (i: number) =>
    little
      ? (short(i) | (short(i + 2) << 16)) >>> 0
      : ((short(i) << 16) | short(i + 2)) >>> 0;
  const directory = start + long(start + 4);
  const limit = Math.min(end, bytes.length);
  if (directory + 2 > limit) return null;
  const entries = short(directory);
  for (let i = 0; i < entries; i++) {
    const entry = directory + 2 + i * 12;
    if (entry + 12 > limit) return null;
    if (short(entry) === 0x0112) return { value: short(entry + 8), offset: entry + 8, little };
  }
  return null;
}

/** The orientation (1 when there is none) and bytes that decoders will not turn. */
export function neutralizeOrientation(bytes: Uint8Array): {
  bytes: Uint8Array;
  orientation: number;
} {
  const tag = findTag(bytes);
  if (!tag || !ORIENTATIONS[tag.value] || tag.value === 1) return { bytes, orientation: 1 };
  const copy = bytes.slice();
  copy[tag.offset] = tag.little ? 1 : 0;
  copy[tag.offset + 1] = tag.little ? 0 : 1;
  return { bytes: copy, orientation: tag.value };
}
