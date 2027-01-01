/** Addresses and place names to coordinates, with the Mapbox geocoder the old app used. */
import { z } from 'zod';

import { env } from '@/config/env';
import type { Coordinates } from '@/domain/location';

export type Address = {
  id: string;
  name: string;
  /** Town, region and country. */
  detail: string;
  coordinates: Coordinates;
  /** How close the map should look for this kind of address. */
  zoom: number;
};

const ZOOM: Record<string, number> = {
  country: 6,
  region: 9,
  district: 11,
  place: 13,
  locality: 14,
  neighborhood: 14,
  postcode: 14,
  street: 15,
};
const HOUSE_ZOOM = 16;

const replySchema = z.object({
  features: z.array(
    z.object({
      id: z.string(),
      geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]) }),
      properties: z.object({
        feature_type: z.string().catch(''),
        name: z.string(),
        place_formatted: z.string().catch(''),
      }),
    }),
  ),
});

/** Nothing is found without a Mapbox token. Results are shown, never stored. */
export async function findAddresses(
  query: string,
  {
    near,
    language,
    token = env.mapboxToken,
    fetchImpl = fetch,
  }: { near: Coordinates; language: string; token?: string; fetchImpl?: typeof fetch },
): Promise<Address[]> {
  if (!token) return [];
  const params = new URLSearchParams({
    q: query,
    limit: '4',
    language,
    proximity: `${near.longitude},${near.latitude}`,
    access_token: token,
  });
  const response = await fetchImpl(`https://api.mapbox.com/search/geocode/v6/forward?${params}`);
  if (!response.ok) throw new Error(`Geocoding failed with ${response.status}`);
  return replySchema.parse(await response.json()).features.map(({ id, geometry, properties }) => {
    const [longitude, latitude] = geometry.coordinates;
    return {
      id,
      name: properties.name,
      detail: properties.place_formatted,
      coordinates: { latitude, longitude },
      zoom: ZOOM[properties.feature_type] ?? HOUSE_ZOOM,
    };
  });
}
