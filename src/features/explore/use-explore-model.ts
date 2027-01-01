import * as Network from 'expo-network';
import * as Speech from 'expo-speech';
import type { TFunction } from 'i18next';
import { useDeferredValue, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { SearchHit } from '@/data/remote/api';
import { fromLiveId, toLiveId } from '@/data/remote/mappers';
import { useAsync, useDebounced, useLastReady } from '@/data/use-async';
import { useThumbnails } from '@/data/use-thumbnails';
import type { LocationExtras } from '@/domain/bunker-type';
import { matchesFilters } from '@/domain/filters';
import { distanceMetres, formatCoordinates } from '@/domain/geo';
import { LIVE_STATUS, statusOf, toTileFilter } from '@/domain/live-map';
import type { Coordinates, HistoricalLocation } from '@/domain/location';
import { parsePosition } from '@/features/contributions/new-location-form';
import {
  aerialImagery,
  aerialTileUrl,
  insideAerialBounds,
  isPhotographed,
} from '@/features/map/aerial';
import { INITIAL_VIEW } from '@/features/map/layers';
import type { InViewFeature, MapContent, Padding, PhotoBubble } from '@/features/map/map-contract';
import { highlightVisited } from '@/features/map/server-layers';
import { toRelief } from '@/features/map/relief';
import { CAN_PROCESS_TILES } from '@/features/map/tiles';
import { textureBase, useServerStyle } from '@/features/map/use-server-style';
import { useVisitedIds } from '@/features/visits/use-visited-ids';
import { formatNumber } from '@/i18n/format';
import { findAddresses, type Address } from '@/services/geocoding';
import { useExplore } from '@/state/explore';
import { useSession } from '@/state/session';
import { useSettings } from '@/state/settings';
import { useUserData } from '@/state/user-data';

import { useSearchHistory } from './use-search-history';

export type ListItem = {
  id: string;
  title: string;
  subtitle: string;
  color: string;
  coordinates: Coordinates | null;
  thumbnail?: string;
  /** From the point the list is about: you, the map centre or a found address. */
  distanceMetres?: number;
};

export type Selection =
  | { status: 'loading'; id: string; preview?: ListItem }
  | { status: 'error'; id: string; message: string; retry: () => void }
  | { status: 'ready'; id: string; location: HistoricalLocation; extras?: LocationExtras };

const NO_PHOTOS: PhotoBubble[] = [];
const NO_SOURCES = {};
const PHOTO_MIN_ZOOM = 14;
const DEFAULT_CENTER = { latitude: INITIAL_VIEW.center[1], longitude: INITIAL_VIEW.center[0] };

function featureItem(feature: InViewFeature, t: TFunction): ListItem {
  const status = statusOf(feature.status);
  return {
    id: toLiveId(feature.id),
    title: feature.title || t('app.common.unnamedPlace'),
    subtitle: t(`app.status.${status}`),
    color: LIVE_STATUS[status].color,
    coordinates: feature.coordinates,
  };
}

/** A place by its app id, from the server. */
export function useLocationRecord(id: string | null): Selection | null {
  const { api } = useSession();
  const liveId = id ? fromLiveId(id) : null;
  const remote = useAsync(api && liveId !== null ? String(liveId) : null, () =>
    api!.location(liveId!),
  );

  if (!id || liveId === null) return null;
  if (remote.status === 'ready') return { status: 'ready', id, ...remote.data };
  if (remote.status === 'error') {
    return { status: 'error', id, message: remote.message, retry: remote.retry };
  }
  return { status: 'loading', id };
}

/** Everything the explore layouts share; the layouts only decide where it goes. */
export function useExploreModel() {
  const { t, i18n } = useTranslation();
  const { api } = useSession();
  const { records, warning } = useUserData();
  const explore = useExplore();
  const { filters, selectedId, select, focus, view, userPosition } = explore;
  const searchHistory = useSearchHistory();

  const network = Network.useNetworkState();
  const offline = network.isConnected === false || network.isInternetReachable === false;

  // The server draws the places as tiles; "visited" combines server and device records.
  const deferredFilters = useDeferredValue(filters);
  const visitedIds = useVisitedIds();
  const { settings } = useSettings();
  const server = useServerStyle(api, settings);
  const serverLayers = useMemo(
    () => highlightVisited(server.style?.overlays.layers ?? [], visitedIds),
    [server.style, visitedIds],
  );

  // Round photos appear once zoomed in far enough for them to be readable.
  const photoIds = useMemo(
    () =>
      api && settings.showPhotos && view && view.zoom >= PHOTO_MIN_ZOOM
        ? view.features.map((f) => f.id)
        : [],
    [api, settings.showPhotos, view],
  );
  const paths = useAsync(photoIds.length > 0 ? `photos:${photoIds.join()}` : null, () =>
    api!.photoPaths(photoIds),
  );
  const knownPaths = useLastReady(paths);
  // Placed exactly on the dots: positions come from the same tiles that draw them.
  const photos = useMemo(() => {
    if (!api || !knownPaths || photoIds.length === 0) return NO_PHOTOS;
    return (view?.features ?? []).flatMap(({ id, coordinates }) => {
      const path = knownPaths.get(id);
      return path ? [{ id, coordinates, url: api.photoUrl(path, textureBase) }] : [];
    });
  }, [api, knownPaths, photoIds, view]);

  // Photos of the chosen year. Their white surroundings are cut from the tiles where
  // possible; elsewhere they are only drawn where the tile under the centre has a photo.
  const aerialId = settings.aerial === 'standard' ? null : settings.aerial;
  const chosen = useMemo(
    () => (aerialId ? aerialImagery(aerialId, settings.infrared) : null),
    [aerialId, settings.infrared],
  );
  const spot =
    chosen && view && insideAerialBounds(view.center) ? aerialTileUrl(chosen, view.center) : null;
  // Keyed on the connection too, so coming back online tries again.
  const aerialCheck = useAsync(spot && `${offline}:${spot}`, () => isPhotographed(spot!));
  const photographed = useLastReady(aerialCheck);
  const aerial = CAN_PROCESS_TILES || (spot && photographed) ? chosen : null;
  const relief = useMemo(
    () => toRelief(settings.relief, settings.reliefStrength, settings.reliefOnly),
    [settings.relief, settings.reliefStrength, settings.reliefOnly],
  );

  const sources = server.style?.overlays.sources;
  const content: MapContent = useMemo(
    () => ({
      headers: api?.tileHeaders ?? {},
      authPrefix: `${api?.baseUrl}/tilesets_service/`,
      sources: sources ?? NO_SOURCES,
      layers: serverLayers,
      filter: toTileFilter(deferredFilters, visitedIds),
      photos,
      textureBase,
    }),
    [api, sources, serverLayers, deferredFilters, visitedIds, photos],
  );

  const query = useDebounced(filters.query.trim(), 350);
  const searching = query.length >= 2;
  const search = useAsync(searching ? query : null, () =>
    api!.search(query, view?.center ?? DEFAULT_CENTER),
  );

  // A found address the list is about, for as long as its search stands.
  const [picked, setPicked] = useState<{ query: string; address: Address } | null>(null);
  const around = picked && picked.query === filters.query.trim() ? picked.address : null;
  const typed = searching ? parsePosition(query) : null;
  const geocode = searching && !around && !typed && query.length >= 3 ? query : null;
  const geocoded = useAsync(geocode, () =>
    findAddresses(geocode!, { near: view?.center ?? DEFAULT_CENTER, language: i18n.language }),
  );
  const addresses: Address[] = around
    ? []
    : typed
      ? [{ id: 'typed', name: formatCoordinates(typed), detail: '', coordinates: typed, zoom: 16 }]
      : geocoded.status === 'ready'
        ? geocoded.data
        : [];

  // A search that names no place, but is an address, lists what is around that address.
  const noNames = searching && search.status === 'ready' && search.data.length === 0;
  const subject = around ?? (noNames ? (addresses[0] ?? null) : null);

  // The places nearest to you, or to the middle of the map.
  const [nearTo, setNearTo] = useState<'me' | 'map'>('me');
  const me = nearTo === 'me' ? userPosition : null;
  const origin = subject?.coordinates ?? me ?? view?.center ?? null;
  // Rounded to about 100 metres, so that small movements do not ask again.
  const spotKey = useDebounced(
    origin && `${origin.latitude.toFixed(3)},${origin.longitude.toFixed(3)}`,
    300,
  );
  // Only asked for while a list is on screen.
  const [listShown, setListShown] = useState(false);
  const listsNearby = Boolean(subject) || !searching;
  const nearby = useAsync(api && listShown && listsNearby && spotKey ? spotKey : null, () => {
    const [latitude, longitude] = spotKey!.split(',').map(Number);
    return api!.around({ latitude, longitude });
  });
  const nearbyHits = useLastReady(nearby);

  const items: ListItem[] = useMemo(() => {
    const toItem = (hit: SearchHit, from: Coordinates | null): ListItem => ({
      id: hit.id,
      title: hit.name,
      subtitle: hit.place || t(`app.status.${hit.status}`),
      color: LIVE_STATUS[hit.status].color,
      coordinates: hit.coordinates,
      distanceMetres: from ? distanceMetres(from, hit.coordinates) : undefined,
    });
    if (!listsNearby) {
      return search.status === 'ready'
        ? search.data.map((hit) => toItem(hit, userPosition))
        : [];
    }
    const visited = new Set(visitedIds);
    return (nearbyHits ?? [])
      .filter((hit) =>
        matchesFilters(hit, visited.has(fromLiveId(hit.id) ?? 0), deferredFilters),
      )
      .map((hit) => toItem(hit, origin))
      .sort((a, b) => (a.distanceMetres ?? 0) - (b.distanceMetres ?? 0));
  }, [listsNearby, search, nearbyHits, deferredFilters, visitedIds, origin, userPosition, t]);

  const [choices, setChoices] = useState<InViewFeature[]>([]);
  // A place pressed on the map, which need not be in the list.
  const [pressed, setPressed] = useState<InViewFeature | null>(null);
  const record = useLocationRecord(selectedId);

  // What is already known about the selected place, to show while its details load.
  const summary = selectedId ? records[selectedId]?.summary : undefined;
  const known: ListItem | undefined =
    items.find((item) => item.id === selectedId) ??
    (pressed && toLiveId(pressed.id) === selectedId ? featureItem(pressed, t) : undefined) ??
    (selectedId && summary
      ? {
          id: selectedId,
          title: summary.name,
          subtitle: summary.place,
          color: LIVE_STATUS.present.color,
          coordinates: { latitude: summary.latitude, longitude: summary.longitude },
        }
      : undefined);

  const thumbnail = useThumbnails([
    ...new Set([...(selectedId ? [selectedId] : []), ...items.map((item) => item.id)]),
  ]);
  const listItems = items.map((item) => ({ ...item, thumbnail: thumbnail(item.id) }));
  const selection: Selection | null =
    record?.status === 'loading' && known
      ? { ...record, preview: { ...known, thumbnail: thumbnail(known.id) } }
      : record;
  const selectedCoordinates =
    selection?.status === 'ready' ? selection.location.coordinates : (known?.coordinates ?? null);
  const selectedColor =
    known?.color ??
    (selection?.status === 'ready' && selection.location.condition === 'demolished'
      ? LIVE_STATUS.demolished.color
      : LIVE_STATUS.present.color);

  const count = items.length;
  const number = formatNumber(count);
  const listState = listsNearby ? nearby : search;
  const listTitle = subject
    ? t('app.list.nearPlace', { place: subject.name })
    : !searching
      ? t('app.list.nearby')
      : search.status === 'loading'
        ? t('app.list.searching')
        : t('app.list.results', { count, number });

  const listEmpty =
    listState.status === 'error'
      ? {
          title: t('app.list.searchFailed'),
          message: listState.message,
          action: { label: t('app.common.tryAgain'), onPress: listState.retry },
        }
      : listState.status !== 'ready'
        ? { title: t('app.list.searchingTitle'), loading: true }
        : listsNearby
          ? { title: t('app.list.noneNearby') }
          : { title: t('app.list.nothingFound'), message: t('app.list.checkSpelling') };

  function open(id: string | null, padding?: Padding, feature?: InViewFeature) {
    setChoices([]);
    setPressed(feature ?? null);
    select(id);
    const item =
      items.find((i) => i.id === id) ?? (feature && id ? featureItem(feature, t) : undefined);
    if (item && settings.speakNames) Speech.speak(item.title);
    if (item?.coordinates && padding) focus(item.coordinates, { padding });
    return id;
  }

  return {
    offline,
    warning,
    /** The server's basemap, once it has loaded. */
    serverBasemap: server.style?.base ?? null,
    styleError: server.error,
    retryStyle: server.retry,
    aerial,
    relief,
    markerScale: settings.markerScale,
    placesHidden: settings.hidePlaces,
    // Being offline has its own notice.
    aerialFailed: aerialCheck.status === 'error' && !offline,
    retryAerial: aerialCheck.retry,
    choices,
    setChoices,
    content,
    items: listItems,
    listTitle,
    listEmpty,
    selection,
    selectedCoordinates,
    selectedColor,
    userPosition,
    history: searchHistory.history,
    rememberSearch: () => searchHistory.remember(filters.query),
    forgetSearch: searchHistory.forget,
    clearHistory: searchHistory.clear,
    /** Layouts say whether a list is on screen, which is when places nearby are asked for. */
    setListShown,
    searching: searching && !around,
    addresses,
    /** Shows the places around a found address. */
    openAddress(address: Address, padding: Padding) {
      searchHistory.remember(filters.query);
      setPicked({ query: filters.query.trim(), address });
      select(null);
      focus(address.coordinates, { zoom: address.zoom, padding });
    },
    /** The choice between you and the map, while the list is about places nearby. */
    nearTo: !searching && !around ? (me ? ('me' as const) : ('map' as const)) : null,
    setNearTo(next: 'me' | 'map') {
      setNearTo(next);
      if (next === 'me' && !userPosition) explore.locate({ stay: true });
    },
    /** Selecting from the list moves the camera; `padding` keeps it clear of panels. */
    openFromList(item: ListItem, padding: Padding) {
      if (searching && !around) searchHistory.remember(filters.query);
      select(item.id);
      if (item.coordinates) focus(item.coordinates, { zoom: 15, padding });
    },
    /** Returns the selected id so layouts can react. */
    openFromMap(
      rawId: string | null,
      padding?: Padding,
      feature = choices.find((choice) => String(choice.id) === rawId),
    ) {
      return open(rawId === null ? null : toLiveId(rawId), padding, feature);
    },
    close: () => open(null),
  };
}

export type ExploreModel = ReturnType<typeof useExploreModel>;
