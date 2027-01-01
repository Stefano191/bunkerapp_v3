import { z } from 'zod';

import type { Coordinates } from '@/domain/location';

const schema = z.object({
  routes: z
    .array(
      z.object({
        distance: z.number(),
        geometry: z.object({ coordinates: z.array(z.tuple([z.number(), z.number()])) }),
      }),
    )
    .min(1),
});

export type Route = { points: Coordinates[]; metres: number };

/** A walking route from Mapbox. Returns `null` when none is available. */
export async function walkingRoute(
  from: Coordinates,
  to: Coordinates,
  token: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<Route | null> {
  if (!token) return null;
  const pair = ({ longitude, latitude }: Coordinates) => `${longitude},${latitude}`;
  try {
    const response = await fetchImpl(
      `https://api.mapbox.com/directions/v5/mapbox/walking/${pair(from)};${pair(to)}` +
        `?geometries=geojson&overview=full&access_token=${token}`,
    );
    if (!response.ok) return null;
    const [route] = schema.parse(await response.json()).routes;
    return {
      metres: route.distance,
      points: route.geometry.coordinates.map(([longitude, latitude]) => ({ longitude, latitude })),
    };
  } catch {
    return null;
  }
}
