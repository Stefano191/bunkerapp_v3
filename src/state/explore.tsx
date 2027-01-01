import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { z } from 'zod';

import { EMPTY_FILTERS, type Filters } from '@/domain/filters';
import type { Coordinates } from '@/domain/location';
import {
  NO_PADDING,
  type CameraRequest,
  type MapView,
  type Padding,
} from '@/features/map/map-contract';
import { locateOnce, type PositionResult } from '@/services/position';

import { useGuide, type Guide } from './use-guide';

export type PositionState = { status: 'idle' } | { status: 'locating' } | PositionResult;

const FILTERS_KEY = 'historicalwartracker.filters';
const VIEW_KEY = 'historicalwartracker.last-view';

const strings = z.array(z.string()).catch([]);
const storedFilters = z.object({
  types: strings,
  wars: strings,
  builders: strings,
  saved: z.enum(['all', 'visited', 'unvisited']).catch('all'),
});
const storedView = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  zoom: z.number().min(0).max(22),
});

function readJson(key: string): Promise<unknown> {
  return Promise.resolve()
    .then(() => AsyncStorage.getItem(key))
    .then((raw) => (raw ? (JSON.parse(raw) as unknown) : null))
    .catch(() => null);
}

function writeJson(key: string, value: unknown) {
  Promise.resolve()
    .then(() => AsyncStorage.setItem(key, JSON.stringify(value)))
    .catch(() => undefined);
}

type ExploreValue = {
  filters: Filters;
  setFilters: (filters: Filters) => void;
  selectedId: string | null;
  select: (id: string | null) => void;
  camera: CameraRequest | null;
  focus: (
    coordinates: Coordinates,
    options?: { zoom?: number; padding?: Padding; pitch?: number },
  ) => void;
  zoomBy: (delta: number) => void;
  /**
   * Set while a new place is being added on the map; `at` is where the map starts, and
   * with `pin` the place is already put there.
   */
  adding: { at?: Coordinates; pin?: boolean } | null;
  startAdding: (at?: Coordinates, pin?: boolean) => void;
  stopAdding: () => void;
  /** Points of the distance tool; `null` while it is off. */
  measure: Coordinates[] | null;
  setMeasure: (update: (current: Coordinates[] | null) => Coordinates[] | null) => void;
  view: MapView | null;
  setView: (view: MapView) => void;
  position: PositionState;
  /** Last successful fix; kept while a newer request is running or has failed. */
  userPosition: Coordinates | null;
  /** Asks where the device is; `stay` leaves the map where it is. */
  locate: (options?: { stay?: boolean }) => Promise<void>;
  /** Set once your position has been shown, until roaming is started or declined. */
  roamOffer: boolean;
  dismissRoamOffer: () => void;
  dismissPositionProblem: () => void;
  guide: Guide;
};

const ExploreContext = createContext<ExploreValue | null>(null);

type Props = { children: ReactNode; getPosition?: () => Promise<PositionResult> };

export function ExploreProvider({ children, getPosition = locateOnce }: Props) {
  const [filters, setFilterState] = useState<Filters>(EMPTY_FILTERS);
  const [selectedId, select] = useState<string | null>(null);
  const [camera, setCamera] = useState<CameraRequest | null>(null);
  const [measure, setMeasure] = useState<Coordinates[] | null>(null);
  const [view, setViewState] = useState<MapView | null>(null);
  const [position, setPosition] = useState<PositionState>({ status: 'idle' });
  const [userPosition, setUserPosition] = useState<Coordinates | null>(null);
  const [adding, setAdding] = useState<ExploreValue['adding']>(null);
  const [roamOffer, setRoamOffer] = useState(false);
  const dismissRoamOffer = useCallback(() => setRoamOffer(false), []);
  const cameraKey = useRef(0);
  const locating = useRef(false);
  const guide = useGuide(setUserPosition);

  const focus = useCallback<ExploreValue['focus']>((coordinates, options = {}) => {
    const { zoom, padding = NO_PADDING, pitch } = options;
    cameraKey.current += 1;
    setCamera({ coordinates, zoom, padding, pitch, key: cameraKey.current });
  }, []);

  const zoomBy = useCallback((delta: number) => {
    cameraKey.current += 1;
    setCamera({ zoomBy: delta, key: cameraKey.current });
  }, []);

  const startAdding = useCallback((at?: Coordinates, pin?: boolean) => {
    select(null);
    setMeasure(null);
    setAdding({ at, pin });
  }, []);
  const stopAdding = useCallback(() => setAdding(null), []);

  // Restores the filters and map position of the previous visit.
  useEffect(() => {
    let cancelled = false;
    readJson(FILTERS_KEY).then((value) => {
      const stored = storedFilters.safeParse(value);
      if (!cancelled && stored.success) {
        setFilterState((current) => ({ ...current, ...(stored.data as Partial<Filters>) }));
      }
    });
    readJson(VIEW_KEY).then((value) => {
      const stored = storedView.safeParse(value);
      // Never overrides a move the user has already asked for. (0, 0) is the map's
      // blank default, which earlier builds could save by mistake.
      if (
        !cancelled &&
        stored.success &&
        cameraKey.current === 0 &&
        (stored.data.latitude !== 0 || stored.data.longitude !== 0)
      ) {
        const { zoom, ...coordinates } = stored.data;
        focus(coordinates, { zoom });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [focus]);

  const setFilters = useCallback((next: Filters) => {
    setFilterState(next);
    const { query: _query, ...rest } = next;
    writeJson(FILTERS_KEY, rest);
  }, []);

  const setView = useCallback((next: MapView) => {
    setViewState(next);
    writeJson(VIEW_KEY, { ...next.center, zoom: next.zoom });
  }, []);

  const locate = useCallback(
    async ({ stay }: { stay?: boolean } = {}) => {
      if (locating.current) return;
      locating.current = true;
      setPosition({ status: 'locating' });
      const result = await getPosition();
      locating.current = false;
      setPosition(result);
      if (result.status === 'ok') {
        setUserPosition(result.coordinates);
        if (!stay) {
          focus(result.coordinates, { zoom: 12 });
          setRoamOffer(true);
        }
      } else if (result.status === 'denied') {
        setUserPosition(null);
      }
    },
    [getPosition, focus],
  );

  const dismissPositionProblem = useCallback(() => setPosition({ status: 'idle' }), []);

  return (
    <ExploreContext
      value={{
        filters,
        setFilters,
        selectedId,
        select,
        camera,
        focus,
        zoomBy,
        adding,
        startAdding,
        stopAdding,
        measure,
        setMeasure,
        view,
        setView,
        position,
        userPosition,
        locate,
        roamOffer,
        dismissRoamOffer,
        dismissPositionProblem,
        guide,
      }}>
      {children}
    </ExploreContext>
  );
}

export function useExplore(): ExploreValue {
  const value = use(ExploreContext);
  if (!value) throw new Error('useExplore needs an ExploreProvider');
  return value;
}

