/** Which place, other than the destination, is close enough to point out on the way. */
import { distanceMetres } from '@/domain/geo';
import type { Coordinates } from '@/domain/location';
import type { TravelMode } from '@/domain/navigation';

/** A place this close to the destination is the destination itself. */
const DESTINATION_METRES = 15;
/** The one being shown stays a little past the distance that brought it up. */
const KEEP_FACTOR = 1.4;

/** Faster travel needs more warning. */
export const passingRadius = (mode: TravelMode, onFoot: boolean) =>
  onFoot || mode === 'pedestrian' ? 75 : mode === 'bicycle' ? 120 : 250;

export type Passing<T> = {
  place: T;
  metres: number;
  /** How many more are as close. */
  others: number;
};

export function pickPassing<T extends { id: string; coordinates: Coordinates }>(
  places: readonly T[],
  position: Coordinates,
  destination: Coordinates,
  radius: number,
  /** The place being shown now, which is not swapped for another while it is close. */
  current: string | null,
  dismissed: ReadonlySet<string>,
): Passing<T> | null {
  const close = places
    .map((place) => ({ place, metres: distanceMetres(position, place.coordinates) }))
    .filter(
      ({ place, metres }) =>
        !dismissed.has(place.id) &&
        metres <= (place.id === current ? radius * KEEP_FACTOR : radius) &&
        distanceMetres(destination, place.coordinates) > DESTINATION_METRES,
    )
    .sort((a, b) => a.metres - b.metres);
  const shown = close.find(({ place }) => place.id === current) ?? close[0];
  return shown ? { ...shown, others: close.length - 1 } : null;
}
