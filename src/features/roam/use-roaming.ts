/** The state of a roaming trip: position, places around, the one headed for, and stats. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Speech from 'expo-speech';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { NearbyHit } from '@/data/remote/api';
import { matchesFilters } from '@/domain/filters';
import { distanceMetres, formatDistance } from '@/domain/geo';
import { bearingBetween } from '@/domain/navigation';
import { toTileFilter } from '@/domain/live-map';
import { fromLiveId } from '@/data/remote/mappers';
import type { Fix } from '@/features/navigation/fix';
import { followPosition, prepareFeed } from '@/features/navigation/location-feed';
import { usePlacesOnTheWay } from '@/features/navigation/use-places-on-the-way';
import { useRecordVisit } from '@/features/visits/record-visit';
import { useVisitedIds } from '@/features/visits/use-visited-ids';
import { LOCALES } from '@/i18n/format';
import type { LanguageCode } from '@/i18n/instance';
import { tick } from '@/services/haptics';
import { locateOnce, type PositionResult } from '@/services/position';
import { useExplore } from '@/state/explore';
import { useSettings } from '@/state/settings';
import { useColorMode } from '@/theme';

import { watchCompass } from './compass';
import * as roam from './roam';

const STORAGE_KEY = 'historicalwartracker.roam';
/** At most one announcement of a new place in this time. */
const SPEAK_GAP_MS = 20_000;
const CELEBRATE_MS = 10_000;
/** A celebration is not replaced by the next one before this. */
const CELEBRATE_MIN_MS = 4000;

export type Live = roam.Motion & { accuracy: number | null; heading: number };

export function useRoaming({
  initialChoice,
  paused,
}: {
  initialChoice: roam.ModeChoice;
  /** While turn-by-turn navigation has taken over the position. */
  paused: boolean;
}) {
  const { t, i18n } = useTranslation();
  const dark = useColorMode() === 'dark';
  const { settings } = useSettings();
  const { filters } = useExplore();

  const [choice, setChoice] = useState(initialChoice);
  const [detector, setDetector] = useState<roam.Detector>({
    mode: 'walk',
    candidate: null,
    since: 0,
  });
  const mode = choice === 'detect' ? detector.mode : choice;

  const [muted, setMuted] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => setMuted(Boolean(raw && JSON.parse(raw).muted)))
      .catch(() => undefined);
  }, []);
  const toggleMute = () => {
    if (!muted) Speech.stop().catch(() => undefined);
    setMuted(!muted);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ muted: !muted })).catch(() => undefined);
  };

  const [live, setLive] = useState<Live | null>(null);
  const [problem, setProblem] = useState<PositionResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [trip, setTrip] = useState(() => roam.startTrip(Date.now()));
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const visitedIds = useVisitedIds();
  const visited = useMemo(() => new Set(visitedIds), [visitedIds]);
  const isVisited = (id: string) => visited.has(fromLiveId(id) ?? 0);
  const filter = useMemo(() => toTileFilter(filters, visitedIds), [filters, visitedIds]);
  const around = usePlacesOnTheWay({
    dark,
    position: live?.position ?? null,
    destination: live?.position ?? { latitude: 0, longitude: 0 },
    mode: roam.TRAVEL_MODE[mode],
    live: null,
    muted: true,
    mapStyle: settings.mapStyle,
    filter,
    refetchMetres: mode === 'car' ? 400 : 150,
  });
  const places = useMemo(
    () =>
      (around.places ?? []).filter((place) =>
        matchesFilters(place, visited.has(fromLiveId(place.id) ?? 0), filters),
      ),
    [around.places, visited, filters],
  );

  const [tracker, setTracker] = useState(roam.NO_TRACKER);
  /** Places chosen or skipped by hand, which must stay known when others are loaded. */
  const [known, setKnown] = useState<Record<string, NearbyHit>>({});
  const [visits, setVisits] = useState<NearbyHit[]>([]);
  const [celebration, setCelebration] = useState<NearbyHit | null>(null);

  const ranked = live ? roam.rank(places, live.position, tracker) : [];
  const targetId = roam.chooseTarget(tracker, ranked);
  if (tracker.current !== targetId) setTracker({ ...tracker, current: targetId });
  const find = (id: string) => places.find((place) => place.id === id) ?? known[id];
  const target = (targetId && find(targetId)) || null;
  const metres = target && live ? distanceMetres(live.position, target.coordinates) : null;
  const heading = live?.heading ?? 0;
  const relative =
    target && live
      ? roam.turnBetween(heading, bearingBetween(live.position, target.coordinates))
      : 0;

  const language = LOCALES[i18n.language as LanguageCode] ?? 'en-US';
  const speak = (text: string) => {
    if (muted) return;
    Speech.stop()
      .catch(() => undefined)
      .then(() => Speech.speak(text, { language }));
  };

  const motionRef = useRef<roam.Motion | null>(null);
  const headingRef = useRef(0);
  const compassRef = useRef<number | null>(null);
  const reachedTime = useRef(0);
  /** A place reached but not yet recorded, as when still driving up to it. */
  const unrecorded = useRef<NearbyHit | null>(null);
  const record = useRecordVisit();
  const recordIfStopped = (motion: roam.Motion, accuracy: number | null) => {
    const place = unrecorded.current;
    if (!place) return;
    if (distanceMetres(motion.position, place.coordinates) > 2 * roam.reachRadius(mode, accuracy)) {
      unrecorded.current = null;
    } else if (roam.countsAsVisit(motion.speed, accuracy)) {
      unrecorded.current = null;
      record(place);
    }
  };

  const update = (fix: Fix) => {
    const time = Date.now();
    const motion = roam.motionFrom(motionRef.current, fix, time);
    motionRef.current = motion;
    headingRef.current = roam.nextHeading(headingRef.current, motion, compassRef.current);
    setProblem(null);
    setNow(time);
    setLive({ ...motion, accuracy: fix.accuracy, heading: headingRef.current });
    setTrip((current) => roam.addToTrip(current, motion.position, fix.accuracy, time));
    setDetector((current) => roam.detectMode(current, motion.speed, time));
    recordIfStopped(motion, fix.accuracy);

    if (!target || time - reachedTime.current < CELEBRATE_MIN_MS) return;
    const left = distanceMetres(motion.position, target.coordinates);
    if (!roam.hasReached(tracker, motion.position, left, mode, fix.accuracy)) return;
    reachedTime.current = time;
    unrecorded.current = target;
    recordIfStopped(motion, fix.accuracy);
    setTracker(roam.reach(tracker, target.id, motion.position));
    setVisits((all) => (all.some((p) => p.id === target.id) ? all : [...all, target]));
    setCelebration(target);
    tick('success');
    speak(t('app.roam.spokenReached', { name: target.name }));
  };

  const turn = (compass: number) => {
    compassRef.current = compass;
    const motion = motionRef.current;
    // Moving, the direction of travel is steadier than the compass.
    if (!motion || (motion.speed > 1.2 && Date.now() - motion.at < roam.STILL_MS)) return;
    const next = roam.nextHeading(headingRef.current, { speed: 0, course: null }, compass);
    if (next === headingRef.current) return;
    headingRef.current = next;
    setLive((current) => current && { ...current, heading: next });
  };

  // Listeners are registered once but must see the current places and settings.
  const handlers = useRef({ update, turn });
  useEffect(() => {
    handlers.current = { update, turn };
  });

  const notification = { title: t('app.roam.notification'), body: t('app.nav.tapToReturn') };
  const notificationRef = useRef(notification);

  useEffect(() => {
    if (paused) return;
    let stopped = false;
    const stops: (() => void)[] = [];
    const keep = (stop: () => void) => (stopped ? stop() : stops.push(stop));
    const run = async () => {
      const first = await locateOnce();
      if (stopped) return;
      if (first.status !== 'ok') return setProblem(first);
      handlers.current.update({
        ...first.coordinates,
        accuracy: first.accuracyMetres,
        speed: 0,
        course: null,
      });
      await prepareFeed();
      keep(await followPosition((fix) => handlers.current.update(fix), notificationRef.current));
      watchCompass((degrees) => handlers.current.turn(degrees))
        .then(keep)
        .catch(() => undefined);
    };
    run().catch(() => setProblem({ status: 'unavailable', reason: 'no-fix' }));
    return () => {
      stopped = true;
      stops.forEach((stop) => stop());
    };
  }, [paused, attempt]);

  // A new place to head for is mentioned once, when it is close enough to matter.
  const announced = useRef(new Set<string>());
  const spokenAt = useRef(0);
  const close = metres !== null && metres <= roam.ANNOUNCE_METRES[mode];
  useEffect(() => {
    if (!target || !close || celebration || announced.current.has(target.id)) return;
    if (Date.now() - spokenAt.current < SPEAK_GAP_MS) return;
    announced.current.add(target.id);
    spokenAt.current = Date.now();
    tick();
    if (muted) return;
    const text = t(`app.roam.spoken.${roam.directionOf(relative)}`, {
      name: target.name,
      distance: formatDistance(metres!),
    });
    // Never cuts off the greeting at a place just reached.
    Speech.isSpeakingAsync()
      .then((speaking) => {
        if (!speaking) Speech.speak(text, { language });
      })
      .catch(() => undefined);
    // Spoken when the place changes or comes close, not on every step after that.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.id, close, celebration]);

  useEffect(() => {
    if (!celebration) return;
    const timer = setTimeout(() => setCelebration(null), CELEBRATE_MS);
    return () => clearTimeout(timer);
  }, [celebration]);

  useEffect(
    () => () => {
      Speech.stop().catch(() => undefined);
    },
    [],
  );

  const remember = (place: NearbyHit) => setKnown((all) => ({ ...all, [place.id]: place }));

  return {
    choice,
    setChoice,
    mode,
    muted,
    toggleMute,
    live,
    /** Metres per second; zero once the position stops changing. */
    speed: live && now - live.at < roam.STILL_MS ? live.speed : 0,
    problem,
    retry: () => {
      setProblem(null);
      setAttempt((n) => n + 1);
      around.retryPlaces();
    },
    trip,
    elapsedMs: now - trip.startedAt,
    basemap: around.basemap,
    basemapFailed: around.failed,
    content: around.content,
    searching: around.places === null && !around.placesFailed,
    placesFailed: around.placesFailed,
    places,
    /** Nearest first, without those skipped or reached. */
    ranked,
    skipped: tracker.skipped.flatMap((id) => find(id) ?? []).reverse(),
    target,
    targetVisited: target !== null && isVisited(target.id),
    metres,
    /** Which way the target is, relative to the way you face. */
    relative,
    pinned: tracker.pinned !== null,
    canGoBack: tracker.skipped.length > 0,
    next: () => {
      if (!target) return;
      remember(target);
      setCelebration(null);
      setTracker(roam.skip(tracker, target.id));
    },
    previous: () => {
      setCelebration(null);
      setTracker(roam.previous(tracker));
    },
    togglePin: () => {
      if (!target) return;
      remember(target);
      setTracker(tracker.pinned ? roam.unpin(tracker) : roam.pin(tracker, target.id));
      tick();
    },
    choose: (place: NearbyHit) => {
      remember(place);
      setCelebration(null);
      setTracker(roam.pin(tracker, place.id));
      tick();
    },
    restore: (id: string) => setTracker(roam.restore(tracker, id)),
    visits,
    celebration,
    endCelebration: () => setCelebration(null),
  };
}

export type Roaming = ReturnType<typeof useRoaming>;
