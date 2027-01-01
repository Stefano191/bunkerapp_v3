import type { z } from 'zod';

import {
  NEARBY_RADII_KM,
  type BunkerType,
  type LocationExtras,
  type NearbyCounts,
} from '@/domain/bunker-type';
import type { LiveStatus } from '@/domain/live-map';
import type { Coordinates, HistoricalLocation } from '@/domain/location';
import type { ServerStyle } from '@/features/map/server-style';
import { i18n } from '@/i18n/instance';

import {
  areaNameOf,
  htmlToText,
  parseCoordinates,
  toBunkerType,
  toLiveId,
  toLocation,
} from './mappers';
import {
  appStatsSchema,
  aroundSchema,
  bubbleSchema,
  bunkerTypeSchema,
  locationResponseSchema,
  nearbySchema,
  newsSchema,
  searchSchema,
  serverCountriesSchema,
  serverStyleSchema,
  userStatsSchema,
} from './schemas';

export type SearchHit = {
  id: string;
  name: string;
  place: string;
  coordinates: Coordinates;
  status: LiveStatus;
};

/** With the values the map's filters work on. */
export type NearbyHit = SearchHit & { type: string; war: string; builder: string };

const NEARBY_LIMIT = 100;

function toHit(row: z.output<typeof searchSchema>[number], pictures = 0): SearchHit[] {
  const coordinates = parseCoordinates(row.coordinates);
  if (!coordinates) return [];
  const icon = row.soorticon;
  return [
    {
      id: toLiveId(row.id),
      name: htmlToText(row.updatenaam) || i18n.t('app.common.unnamedPlace'),
      place: [row.cityname, row.countryname].filter(Boolean).join(', '),
      coordinates,
      status:
        icon === 'broken'
          ? 'demolished'
          : icon === 'museum' || icon === 'monument'
            ? icon
            : pictures > 0
              ? 'documented'
              : 'present',
    },
  ];
}

export type NewsItem = {
  id: number;
  title: string;
  titleEn: string;
  message: string;
  messageEn: string;
  date: string;
  author: string;
};

export type AccountStats = {
  photos: number;
  locations: number;
  viewed: number;
  visited: { id: number; name: string; place: string }[];
};

export type LocationRecord = { location: HistoricalLocation; extras: LocationExtras };

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

type Fetch = typeof fetch;

/** Calls to the authentication service that happen before signing in. */
export async function authRequest(
  baseUrl: string,
  path: string,
  body: object,
  fetchImpl: Fetch = fetch,
): Promise<string> {
  const response = await request(fetchImpl, `${baseUrl}/authentication_service/api/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return response.text();
}

async function request(fetchImpl: Fetch, url: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetchImpl(url, init);
  } catch {
    throw new ApiError(i18n.t('app.errors.unreachable'));
  }
  if (!response.ok) {
    throw new ApiError(
      response.status === 401
        ? i18n.t('app.errors.sessionExpired')
        : i18n.t('app.errors.status', { status: response.status }),
      response.status,
    );
  }
  return response;
}

/** The only non-GET request this client makes: obtaining a session token. */
export async function signIn(
  baseUrl: string,
  username: string,
  password: string,
  fetchImpl: Fetch = fetch,
): Promise<string> {
  const url = `${baseUrl}/authentication_service/api/authenticate/login`;
  const response = await request(fetchImpl, url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, license: '', cpu: null, language: 'en' }),
  }).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 401) {
      throw new ApiError(i18n.t('app.errors.badLogin'), 401);
    }
    if (error instanceof ApiError && error.status === undefined) {
      // A browser reports a refused web address the same way as a network failure.
      throw new ApiError(i18n.t('app.errors.signInBlocked'));
    }
    throw error;
  });
  const token = (await response.text()).trim().replace(/^"|"$/g, '');
  if (token.split('.').length !== 3) throw new ApiError(i18n.t('app.errors.noSession'));
  return token;
}

export type RemoteApi = ReturnType<typeof createRemoteApi>;

export function createRemoteApi(options: {
  baseUrl: string;
  token: string;
  onUnauthorized?: () => void;
  fetchImpl?: Fetch;
}) {
  const { baseUrl, token, onUnauthorized, fetchImpl = fetch } = options;
  const service = `${baseUrl}/location_service/api`;
  // The server expects the bare token, without a "Bearer" prefix.
  const headers = { Authorization: token };
  // Image paths come from the server; keep them inside the location service.
  const imageUrl = (path: string) => {
    const relative = path.replace(/^\/+/, '');
    return `${service}/${relative.startsWith('items/') ? 'images/' : ''}${relative}`;
  };

  async function get<T extends z.ZodType>(path: string, schema: T): Promise<z.output<T>> {
    let json: unknown;
    try {
      json = await (await request(fetchImpl, `${service}/${path}`, { headers })).json();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onUnauthorized?.();
      throw error instanceof ApiError ? error : new ApiError(i18n.t('app.errors.unreadable'));
    }
    const result = schema.safeParse(json);
    if (!result.success) throw new ApiError(i18n.t('app.errors.format'));
    return result.data;
  }

  const locations = new Map<number, Promise<LocationRecord>>();
  const nearbyCounts = new Map<string, Promise<NearbyCounts>>();
  const paths = new Map<number, Promise<string | null>>();
  let types: Promise<BunkerType[]> | undefined;

  async function loadLocation(id: number): Promise<LocationRecord> {
    const raw = await get(`location/${id}/main`, locationResponseSchema);
    const location = toLocation(raw, { image: imageUrl, page: (n) => `${baseUrl}/location/${n}` });
    const type = raw.locationInformation?.information[0];
    return {
      location,
      extras: {
        areaName: areaNameOf(raw.locationMenu?.menunaam),
        bunkerType: type ? toBunkerType(type, imageUrl) : undefined,
        photoCount: raw.locationImages?.numberOfImages,
      },
    };
  }

  /** Asks once per key and shares the answer; failures are forgotten so they can be retried. */
  function cached<K, V>(cache: Map<K, Promise<V>>, key: K, load: () => Promise<V>): Promise<V> {
    let pending = cache.get(key);
    if (!pending) {
      pending = load();
      cache.set(key, pending);
      pending.catch(() => cache.delete(key));
    }
    return pending;
  }

  /**
   * The round preview photo of each place, as a path, or `null` without one.
   * Only places not asked about before are requested, in one call.
   */
  async function photoPaths(ids: readonly number[]): Promise<ReadonlyMap<number, string | null>> {
    const missing = ids.filter((id) => !paths.has(id));
    if (missing.length > 0) {
      const batch = get(`location/rounded_first_images?ids=${missing.join(',')}`, bubbleSchema).then(
        (rows) =>
          new Map(
            rows.map((row) => [
              row.id,
              row.image
                ? `images/${row.image}`
                : row.drawing
                  ? `tekeningen/rounded/${row.drawing}`
                  : null,
            ]),
          ),
      );
      for (const id of missing) {
        cached(paths, id, () => batch.then((found) => found.get(id) ?? null));
      }
    }
    return new Map(await Promise.all(ids.map(async (id) => [id, await paths.get(id)!] as const)));
  }

  return {
    baseUrl,
    /** Root of the location service, for image URLs built by feature modules. */
    service,
    imageUrl,
    get,

    /** The countries in the server's list. A refusal here never signs the user out. */
    async countries() {
      const url = `${service}/location/countries`;
      const response = await request(fetchImpl, url, { headers });
      return serverCountriesSchema.parse(await response.json());
    },

    /** Writes (uploads, reports, profile changes). Send JSON objects or FormData. */
    async send<T extends z.ZodType>(
      method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
      path: string,
      body: object | FormData | undefined,
      schema?: T,
    ): Promise<z.output<T>> {
      const form = typeof FormData !== 'undefined' && body instanceof FormData;
      let response: Response;
      try {
        response = await request(fetchImpl, `${service}/${path}`, {
          method,
          // Fetch sets the multipart boundary itself for FormData.
          headers: form ? headers : { ...headers, 'Content-Type': 'application/json' },
          body: body === undefined ? undefined : form ? (body as FormData) : JSON.stringify(body),
        });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) onUnauthorized?.();
        throw error;
      }
      if (!schema) return undefined as z.output<T>;
      const result = schema.safeParse(await response.json().catch(() => undefined));
      if (!result.success) throw new ApiError(i18n.t('app.errors.format'));
      return result.data;
    },

    tileHeaders: headers,

    async search(query: string, near: Coordinates): Promise<SearchHit[]> {
      const params = new URLSearchParams({
        search: query,
        limit: '50',
        mapCenterCoordinates: `${near.longitude},${near.latitude}`,
      });
      const rows = await get(`location/search?${params}`, searchSchema);
      return rows.slice(0, 100).flatMap((row) => toHit(row));
    },

    /** The places nearest to a point, closest first. */
    async around({ latitude, longitude }: Coordinates): Promise<NearbyHit[]> {
      const query = `lat=${latitude}&lng=${longitude}&limit=${NEARBY_LIMIT}`;
      const rows = await get(`location/nearby/search?${query}`, aroundSchema);
      return rows.flatMap((row) =>
        toHit(row, row.pictures).map((hit) => ({
          ...hit,
          type: row.soorticon,
          war: row.war,
          builder: row.builder === 'onbekend' ? '' : row.builder,
        })),
      );
    },

    /** Cached per session, so reopening a place is instant. Failures are not cached. */
    location: (id: number) => cached(locations, id, () => loadLocation(id)),

    /** Slower than the place itself (about a second), so asked for separately. */
    nearby({ latitude, longitude }: Coordinates): Promise<NearbyCounts> {
      const query = `lat=${latitude}&lng=${longitude}`;
      return cached(nearbyCounts, query, async () => {
        const n = await get(`location/nearby/numbers?${query}`, nearbySchema);
        return NEARBY_RADII_KM.map((radiusKm) => ({ radiusKm, count: n[`within${radiusKm}km`] }));
      });
    },

    bunkerTypes(): Promise<BunkerType[]> {
      types ??= get('drawings', bunkerTypeSchema.array())
        .then((rows) => rows.map((row) => toBunkerType(row, imageUrl)))
        .catch((error: unknown) => {
          types = undefined;
          throw error;
        });
      return types;
    },

    async news(): Promise<NewsItem[]> {
      const rows = await get('news', newsSchema);
      return rows.map((row) => ({
        id: row.id,
        title: htmlToText(row.title),
        titleEn: htmlToText(row.title_en),
        message: htmlToText(row.message),
        messageEn: htmlToText(row.message_en),
        date: row.timestamp.slice(0, 10),
        author: row.username,
      }));
    },

    async accountStats(): Promise<AccountStats> {
      const stats = await get('user/stats', userStatsSchema);
      return {
        photos: stats.uploaded_pictures.length,
        locations: stats.uploaded_locations.length,
        viewed: stats.locations_viewed.length,
        visited: stats.locations_visited.map((v) => ({
          id: v.updateid,
          name: htmlToText(v.updatenaam),
          place: [v.cityname, v.countryname].filter(Boolean).join(', '),
        })),
      };
    },

    async totals(): Promise<{ locations: number; photos: number }> {
      const { numbers } = await get('app_stats', appStatsSchema);
      return { locations: numbers.total_locations, photos: numbers.total_pictures };
    },

    mapStyle(name: string): Promise<ServerStyle> {
      return get(`map/style/${name}`, serverStyleSchema) as Promise<ServerStyle>;
    },

    photoPaths,

    /** Map textures may need another base address than lists do (see `textureBase`). */
    photoUrl: (path: string, base = baseUrl) => `${base}/location_service/api/${path}`,
  };
}
