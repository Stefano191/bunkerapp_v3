/**
 * Where on screen the pin of a new place goes: the part of the map that no card,
 * warning or status bar covers. Screen positions are points from the map's top left.
 */
import type { Coordinates } from '@/domain/location';

import { HANDLE_LOOKS } from './drawing';
import type { Padding } from './map-contract';

export type Size = { width: number; height: number };

/** What the map saw there once it came to rest. */
export type PickView = {
  size: Size;
  /** How much of each side of the map is covered. */
  covered: Padding;
  zoom: number;
  /** The place under the point where the pin is put. */
  under: Coordinates;
  /** The pin that was asked about, and where it is on screen. */
  pin: Coordinates | null;
  pinAt: readonly number[] | null;
};

const PIN = HANDLE_LOOKS.pin.height;
const GAP = 8;

/** Where the pin's tip goes: the pin is in the middle of the uncovered map. */
export function pickPoint({ width, height }: Size, covered: Padding): [number, number] {
  const bottom = height - covered.bottom;
  const middle = (covered.top + bottom + PIN) / 2;
  // In a very small gap the pin rather slips under a warning than behind the card.
  const y = Math.min(Math.max(middle, covered.top + PIN), bottom - GAP);
  return [(covered.left + width - covered.right) / 2, y];
}

/** Whether at least the head of a pin standing on `x, y` can be seen. */
export function isPinVisible([x, y]: readonly number[], size: Size, covered: Padding): boolean {
  return (
    x >= covered.left &&
    x <= size.width - covered.right &&
    y - PIN / 2 >= covered.top &&
    y <= size.height - covered.bottom
  );
}

/** Camera padding that brings the place moved to under the pick point. */
export function cameraPadding(size: Size, covered: Padding): Padding {
  const [x, y] = pickPoint(size, covered);
  return {
    left: Math.max(0, 2 * x - size.width),
    right: Math.max(0, size.width - 2 * x),
    top: Math.max(0, 2 * y - size.height),
    bottom: Math.max(0, size.height - 2 * y),
  };
}

/** Wide and low screens, such as a phone on its side, have the card beside the map. */
export const usesSideCard = ({ width, height }: Size) => width > height && height < 700;
