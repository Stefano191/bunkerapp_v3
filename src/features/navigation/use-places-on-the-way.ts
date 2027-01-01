import * as Speech from 'expo-speech';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { fromLiveId } from '@/data/remote/mappers';
import { useAsync, useLastReady } from '@/data/use-async';
import { distanceMetres } from '@/domain/geo';
import type { Coordinates } from '@/domain/location';
import type { TravelMode } from '@/domain/navigation';
import type { MapContent, PhotoBubble } from '@/features/map/map-contract';
import { highlightVisited } from '@/features/map/server-layers';
import { textureBase, useServerStyle } from '@/features/map/use-server-style';
import { useVisitedIds } from '@/features/visits/use-visited-ids';
import { LOCALES } from '@/i18n/format';
import type { LanguageCode } from '@/i18n/instance';
import { tick } from '@/services/haptics';
import { useSession } from '@/state/session';
import { useSettings, type Settings } from '@/state/settings';

import { passingRadius, pickPassing } from './passing';
import type { Live } from './use-navigation';

/** The places around are asked for again after moving this far. */
const REFETCH_METRES = 150;
/** Only the nearest get their round photo on the map. */
const PHOTOS = 40;
/** At most one spoken mention in this time, as places often come in groups. */
const SPEAK_GAP_MS = 30_000;

/**
 * The server's navigation style with every place on it, and the place being passed.
 * `position` is where the journey is, or will start.
 */
export function usePlacesOnTheWay(options: {
  dark: boolean;
  position: Coordinates | null;
  destination: Coordinates;
  mode: TravelMode;
  live: Live | null;
  muted: boolean;
  /** Another of the server's map styles than the navigation one. */
  mapStyle?: Settings['mapStyle'];
  /** Which places the tiles show. */
  filter?: unknown[] | null;
  refetchMetres?: number;
}) {
  const { position, destination, mode, live, muted, dark } = options;
  const { filter = null, refetchMetres = REFETCH_METRES } = options;
  const { t, i18n } = useTranslation();
  const { api } = useSession();
  const { settings } = useSettings();
  const server = useServerStyle(api, {
    ...settings,
    mapStyle: options.mapStyle ?? (dark ? 'night-navigation' : 'day-navigation'),
    // Places are always shown here, whatever the explore map hides.
    hidePlaces: false,
  });

  const [center, setCenter] = useState<Coordinates | null>(null);
  if (position && (!center || distanceMetres(center, position) > refetchMetres)) {
    setCenter(position);
  }
  const found = useAsync(api && center ? `${center.latitude},${center.longitude}` : null, () =>
    api!.around(center!),
  );
  const places = useLastReady(found);

  const photoIds = useMemo(
    () =>
      settings.showPhotos
        ? (places ?? []).slice(0, PHOTOS).flatMap((place) => fromLiveId(place.id) ?? [])
        : [],
    [places, settings.showPhotos],
  );
  const paths = useAsync(api && photoIds.length > 0 ? photoIds.join() : null, () =>
    api!.photoPaths(photoIds),
  );
  const knownPaths = useLastReady(paths);
  const photos = useMemo<PhotoBubble[]>(
    () =>
      (places ?? []).flatMap((place) => {
        const id = fromLiveId(place.id);
        const path = id === null ? null : knownPaths?.get(id);
        return path
          ? [{ id: id!, coordinates: place.coordinates, url: api!.photoUrl(path, textureBase) }]
          : [];
      }),
    [api, places, knownPaths],
  );

  const visitedIds = useVisitedIds();
  const overlays = server.style?.overlays;
  // Names of visited places are green, as on the explore map.
  const layers = useMemo(
    () => highlightVisited(overlays?.layers ?? [], visitedIds),
    [overlays, visitedIds],
  );
  const content = useMemo<MapContent | null>(
    () =>
      api && overlays
        ? {
            headers: api.tileHeaders,
            authPrefix: `${api.baseUrl}/tilesets_service/`,
            sources: overlays.sources,
            layers,
            filter,
            photos,
            textureBase,
          }
        : null,
    [api, overlays, layers, photos, filter],
  );

  const driving = live !== null && !live.arrived;
  const [shownId, setShownId] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const passing = driving
    ? pickPassing(
        places ?? [],
        live.position,
        destination,
        passingRadius(mode, live.onFoot !== null),
        shownId,
        dismissed,
      )
    : null;
  if ((passing?.place.id ?? null) !== shownId) setShownId(passing?.place.id ?? null);

  const mentioned = useRef(new Set<string>());
  const spokenAt = useRef(0);
  const name = passing?.place.name;
  useEffect(() => {
    if (!shownId || !name || mentioned.current.has(shownId)) return;
    mentioned.current.add(shownId);
    tick();
    if (muted || Date.now() - spokenAt.current < SPEAK_GAP_MS) return;
    // Never talks over a turn instruction.
    Speech.isSpeakingAsync()
      .then((speaking) => {
        if (speaking) return;
        spokenAt.current = Date.now();
        Speech.speak(t('app.nav.passingSpoken', { name }), {
          language: LOCALES[i18n.language as LanguageCode] ?? 'en-US',
        });
      })
      .catch(() => undefined);
  }, [shownId, name, muted, t, i18n.language]);

  return {
    /** `null` until the server's style is there; `failed` when it will not come. */
    basemap: server.style?.base ?? null,
    failed: server.error !== null,
    content,
    /** The places around, or `null` while they are looked for. */
    places,
    placesFailed: found.status === 'error',
    retryPlaces: found.retry,
    passing,
    dismiss: (id: string) => setDismissed((current) => new Set(current).add(id)),
  };
}
