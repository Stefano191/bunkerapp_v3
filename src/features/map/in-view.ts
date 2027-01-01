import type { Feature } from 'geojson';

import type { Coordinates } from '@/domain/location';
import { distanceMetres } from '@/domain/geo';

import type { InViewFeature, MapView } from './map-contract';

/** Below this zoom a viewport holds too many points for a useful list. */
export const IN_VIEW_MIN_ZOOM = 10;
const IN_VIEW_LIMIT = 250;

/** Rendered tile features repeat across tile edges; keep one of each, nearest first. */
export function toInView(features: readonly Feature[], center: Coordinates): InViewFeature[] {
  const unique = new Map<number, InViewFeature>();
  for (const { geometry, properties } of features) {
    if (geometry.type !== 'Point' || typeof properties?.id !== 'number') continue;
    const [longitude, latitude] = geometry.coordinates;
    unique.set(properties.id, {
      id: properties.id,
      title: String(properties.title ?? ''),
      status: Number(properties.K),
      coordinates: { latitude, longitude },
    });
  }
  return [...unique.values()]
    .map((feature) => ({ feature, distance: distanceMetres(center, feature.coordinates) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, IN_VIEW_LIMIT)
    .map((entry) => entry.feature);
}

/** Cheap identity check, so an unchanged view never triggers another render. */
export function viewSignature({ center, zoom, features }: MapView): string {
  return [
    center.latitude.toFixed(4),
    center.longitude.toFixed(4),
    zoom.toFixed(1),
    features.map((f) => f.id).join(),
  ].join('|');
}
