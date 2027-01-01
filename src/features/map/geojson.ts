import type { Feature, FeatureCollection, Point } from 'geojson';

import type { Coordinates } from '@/domain/location';

const pointFeature = (
  { latitude, longitude }: Coordinates,
  properties: Record<string, string> = {},
): Feature<Point> => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [longitude, latitude] },
  properties,
});

export function singlePoint(
  coordinates: Coordinates | null,
  properties?: Record<string, string>,
): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: coordinates ? [pointFeature(coordinates, properties)] : [],
  };
}

export function measureCollection(points: readonly Coordinates[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: [
      ...points.map((point) => pointFeature(point)),
      ...(points.length > 1
        ? [
            {
              type: 'Feature' as const,
              geometry: {
                type: 'LineString' as const,
                coordinates: points.map((p) => [p.longitude, p.latitude]),
              },
              properties: {},
            },
          ]
        : []),
    ],
  };
}
