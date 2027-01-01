import { distanceUnits, formatNumber } from '@/i18n/format';

import type { Coordinates } from './location';

const EARTH_RADIUS_M = 6_371_008;
const toRad = (degrees: number) => (degrees * Math.PI) / 180;

/** Straight-line (great-circle) distance, not travel distance. */
export function distanceMetres(a: Coordinates, b: Coordinates): number {
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatDistance(metres: number): string {
  const units = distanceUnits();
  if (metres < 995) return `${Math.round(metres / 10) * 10} ${units.m}`;
  if (metres < 9950) {
    return `${formatNumber(metres / 1000, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${units.km}`;
  }
  return `${Math.round(metres / 1000)} ${units.km}`;
}

export function formatArea(squareMetres: number): string {
  const units = distanceUnits();
  if (squareMetres < 1_000_000) {
    return `${formatNumber(Math.round(squareMetres))} ${units.m.replace('.', '')}²`;
  }
  return `${formatNumber(squareMetres / 1_000_000, { maximumFractionDigits: 2 })} ${units.km}²`;
}

export function formatCoordinates({ latitude, longitude }: Coordinates): string {
  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
}
