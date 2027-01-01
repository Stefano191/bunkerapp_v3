import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Speech from 'expo-speech';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { env } from '@/config/env';
import { useAsync } from '@/data/use-async';
import { distanceMetres } from '@/domain/geo';
import type { Coordinates } from '@/domain/location';
import {
  bearingBetween,
  dueAnnouncement,
  headingAhead,
  isOffRoute,
  progressAt,
  snapToRoute,
  type NavRoute,
  type Progress,
  type TravelMode,
} from '@/domain/navigation';
import { phrases } from '@/domain/navigation-phrases';
import { useRecordVisit } from '@/features/visits/record-visit';
import { formatNumber, LOCALES } from '@/i18n/format';
import type { LanguageCode } from '@/i18n/instance';
import { tick } from '@/services/haptics';
import { locateOnce } from '@/services/position';
import { fetchRoutes } from '@/services/routing';

import type { Fix } from './fix';
import { followPosition, prepareFeed } from './location-feed';

export type Destination = {
  name: string;
  coordinates: Coordinates;
  /** The place, when known, so that arriving counts as visiting it. */
  id?: string;
};

/** What the screen shows while navigating. */
export type Live = {
  route: NavRoute;
  position: Coordinates;
  /** Direction the map and arrow point. */
  bearing: number;
  speed: number;
  progress: Progress;
  /** Metres to the destination once the road has ended, otherwise `null`. */
  onFoot: number | null;
  arrived: boolean;
};

const STORAGE_KEY = 'historicalwartracker.navigation';
const preferences = z.object({
  mode: z.enum(['auto', 'bicycle', 'pedestrian']).catch('auto'),
  muted: z.boolean().catch(false),
});

/** Within this distance of the place, the journey is over. */
const ARRIVE_METRES = 20;
/** A road that ends further from the place than this is continued on foot. */
const ON_FOOT_GAP = 40;
const REROUTE_PAUSE_MS = 8000;
const SIGNAL_LOST_MS = 12_000;

type Session = {
  route: NavRoute;
  segment: number;
  said: Set<string>;
  startedAt: number;
  /** Set once an outdated preview route has been replaced, or cannot be any more. */
  replanned: boolean;
  /** Whether the route has been reached; until then, standing beside it is normal. */
  joined: boolean;
  /** How far from the route the journey along it started. */
  startOffset: number | null;
  offCount: number;
  rerouting: boolean;
  reroutedAt: number;
  onFoot: boolean;
  bearing: number;
  compass: number | null;
  fix: Fix | null;
  fixAt: number;
  stop: (() => void)[];
};

export function useNavigation(destination: Destination, startMode?: TravelMode) {
  const { t, i18n } = useTranslation();
  const language = LOCALES[i18n.language as LanguageCode] ?? 'en-US';
  const words = phrases(t, formatNumber);

  const [prefs, setPrefs] = useState<z.infer<typeof preferences> | null>(null);
  const [choice, setChoice] = useState(0);
  const [live, setLive] = useState<Live | null>(null);
  const [rerouting, setRerouting] = useState(false);
  const [signalLost, setSignalLost] = useState(false);
  const session = useRef<Session | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => preferences.parse(raw ? JSON.parse(raw) : {}))
      .catch(() => preferences.parse({}))
      .then(setPrefs);
  }, []);

  const savePrefs = (change: Partial<z.infer<typeof preferences>>) => {
    const next = { ...preferences.parse(prefs ?? {}), ...change };
    setPrefs(next);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => undefined);
  };
  // Coming from roaming, the route starts with the way of travelling used there.
  const [givenMode, setGivenMode] = useState(startMode);
  const mode: TravelMode = givenMode ?? prefs?.mode ?? 'auto';
  const muted = prefs?.muted ?? false;

  const position = useAsync('position', () => locateOnce());
  const origin =
    position.status === 'ready' && position.data.status === 'ok' ? position.data.coordinates : null;
  const located = origin !== null;
  useEffect(() => {
    // Asked here, so that no dialog is open when the journey starts.
    if (located) prepareFeed();
  }, [located]);

  const plan = useAsync(
    prefs && origin ? `${mode}:${language}:${origin.latitude},${origin.longitude}` : null,
    () =>
      fetchRoutes(
        { from: origin!, to: destination.coordinates, mode, language },
        env.routingUrl,
      ),
  );

  const speak = (text: string | null | undefined) => {
    if (!text || muted) return;
    // A newer instruction replaces one that is still being read.
    Speech.stop()
      .catch(() => undefined)
      .then(() => Speech.speak(text, { language }));
  };

  const end = () => {
    session.current?.stop.forEach((stop) => stop());
    if (session.current) session.current.stop = [];
  };

  const record = useRecordVisit();
  const arrive = (s: Session, at: Coordinates, progress: Progress) => {
    end();
    session.current = null;
    const { id, name, coordinates } = destination;
    // A poor fix could put you there from streets away.
    if (id && (s.fix?.accuracy ?? 0) <= 50) record({ id, name, coordinates });
    tick('success');
    speak(words.arrived);
    setLive({
      route: s.route,
      position: at,
      bearing: s.bearing,
      speed: 0,
      progress,
      onFoot: null,
      arrived: true,
    });
  };

  const reroute = async (s: Session, from: Coordinates, course: number | null) => {
    s.rerouting = true;
    setRerouting(true);
    speak(words.rerouting);
    try {
      const [route] = await fetchRoutes(
        { from, to: destination.coordinates, mode, language, heading: course ?? undefined },
        env.routingUrl,
      );
      if (session.current !== s) return;
      Object.assign(s, {
        route,
        segment: 0,
        joined: false,
        startOffset: null,
        offCount: 0,
        onFoot: false,
      });
      s.said.clear();
      const progress = progressAt(route, snapToRoute(route, from));
      setLive((current) => current && { ...current, route, progress });
      speak(route.steps[0].spoken);
    } catch {
      // Still off the route: the next fixes try again after the pause.
    } finally {
      s.rerouting = false;
      s.reroutedAt = Date.now();
      if (session.current === s) setRerouting(false);
    }
  };

  const update = (fix: Fix) => {
    const s = session.current;
    if (!s) return;
    s.fix = fix;
    s.fixAt = Date.now();
    setSignalLost(false);

    const here = { latitude: fix.latitude, longitude: fix.longitude };
    const remaining = distanceMetres(here, destination.coordinates);
    const snapped = snapToRoute(s.route, here, s.segment);
    const progress = progressAt(s.route, snapped);
    if (remaining <= Math.max(ARRIVE_METRES, Math.min(fix.accuracy ?? 0, 30))) {
      return arrive(s, here, progress);
    }

    // The preview may be old: plan again if the journey starts away from its route.
    // The first fixes can be cached ones, so this looks at a few seconds of them.
    if (!s.replanned && snapped.offset > 100) {
      s.replanned = true;
      reroute(s, here, fix.course);
    } else if (Date.now() - s.startedAt > 10_000) {
      s.replanned = true;
    }

    const away = !s.onFoot && isOffRoute(snapped.offset, fix.accuracy, mode);
    s.startOffset ??= snapped.offset;
    if (!away) s.joined = true;
    // Before the route is reached, only moving further from it counts.
    let off = away && (s.joined || snapped.offset > s.startOffset + 50);
    if (!away) {
      s.segment = snapped.segment;
      s.offCount = 0;
    } else if (off) {
      s.offCount += 1;
    }

    // Walking close to the place, its direction helps more than a new route.
    if (off && mode === 'pedestrian' && s.offCount >= 3 && remaining < 200) {
      off = false;
      s.onFoot = true;
      speak(words.onFoot);
    }
    if (!s.onFoot && !away && progress.remainingMetres < 25) {
      const gap = distanceMetres(s.route.points.at(-1)!, destination.coordinates);
      if (gap <= ON_FOOT_GAP) return arrive(s, here, progress);
      s.onFoot = true;
      speak(words.onFoot);
    }

    const strayed = away || s.onFoot;
    const walking = mode === 'pedestrian' || s.onFoot;
    if (walking && fix.speed < 1 && s.compass !== null) s.bearing = s.compass;
    else if (!strayed) s.bearing = headingAhead(s.route, snapped.along);
    else if (fix.course !== null) s.bearing = fix.course;
    else if (s.onFoot) s.bearing = bearingBetween(here, destination.coordinates);

    if (off && s.offCount >= 3 && !s.rerouting && Date.now() - s.reroutedAt > REROUTE_PAUSE_MS) {
      reroute(s, here, fix.course);
    }

    if (!strayed) {
      const text = dueAnnouncement(
        s.route,
        progress,
        mode,
        fix.speed,
        s.said,
        words.withDistance,
      );
      // "You have arrived" would be too early when the place lies beyond the road.
      const premature =
        text === s.route.steps.at(-1)!.spoken &&
        distanceMetres(s.route.points.at(-1)!, destination.coordinates) > ON_FOOT_GAP;
      if (text && !premature) {
        if (text === s.route.steps[progress.next].spoken) tick();
        speak(text);
      }
    }

    setLive({
      route: s.route,
      position: strayed ? here : snapped.point,
      bearing: s.bearing,
      speed: fix.speed,
      progress,
      onFoot: s.onFoot ? remaining : null,
      arrived: false,
    });
  };

  // Listeners are registered once per journey but must see the current settings.
  const handler = useRef(update);
  useEffect(() => {
    handler.current = update;
  });

  const start = async () => {
    const route = plan.status === 'ready' ? plan.data[choice] : undefined;
    if (!route || !origin || session.current) return;
    const s: Session = {
      route,
      segment: 0,
      said: new Set(),
      startedAt: Date.now(),
      replanned: false,
      joined: false,
      startOffset: null,
      offCount: 0,
      rerouting: false,
      reroutedAt: 0,
      onFoot: false,
      bearing: headingAhead(route, 0),
      compass: null,
      fix: null,
      fixAt: Date.now(),
      stop: [],
    };
    session.current = s;
    setRerouting(false);
    setLive({
      route,
      position: route.points[0],
      bearing: s.bearing,
      speed: 0,
      progress: progressAt(route, snapToRoute(route, origin)),
      onFoot: null,
      arrived: false,
    });
    speak(route.steps[0].spoken);

    const lost = setInterval(() => setSignalLost(Date.now() - s.fixAt > SIGNAL_LOST_MS), 3000);
    s.stop.push(() => clearInterval(lost));
    // Each subscription is released at once if the journey ended while it was set up.
    const keep = (stop: () => void) => (session.current === s ? s.stop.push(stop) : stop());

    Location.watchHeadingAsync(({ trueHeading, magHeading }) => {
      const compass = trueHeading >= 0 ? trueHeading : magHeading;
      const previous = s.compass;
      s.compass = compass;
      // Turns the map while standing still on foot.
      const walking = mode === 'pedestrian' || s.onFoot;
      const moved = previous === null || Math.abs(((compass - s.bearing + 540) % 360) - 180) > 12;
      if (walking && moved && (s.fix?.speed ?? 0) < 1 && session.current === s) {
        s.bearing = compass;
        setLive((current) => current && { ...current, bearing: compass });
      }
    })
      .then((subscription) => keep(() => subscription.remove()))
      .catch(() => undefined);

    const onFix = (fix: Fix) => handler.current(fix);
    try {
      keep(
        await followPosition(onFix, {
          title: t('app.nav.navigatingTo', { name: destination.name }),
          body: t('app.nav.tapToReturn'),
        }),
      );
    } catch {
      setSignalLost(true);
    }
  };

  const stop = () => {
    end();
    session.current = null;
    Speech.stop().catch(() => undefined);
    setLive(null);
    setRerouting(false);
    setSignalLost(false);
    // The preview then starts from where the journey was ended.
    position.retry();
  };

  // Leaving the screen ends the journey.
  useEffect(
    () => () => {
      session.current?.stop.forEach((release) => release());
      session.current = null;
      Speech.stop().catch(() => undefined);
    },
    [],
  );

  return {
    position,
    origin,
    plan,
    mode,
    setMode: (next: TravelMode) => {
      setChoice(0);
      setGivenMode(undefined);
      savePrefs({ mode: next });
    },
    muted,
    toggleMute: () => {
      if (!muted) Speech.stop().catch(() => undefined);
      savePrefs({ muted: !muted });
    },
    choice,
    setChoice,
    live,
    rerouting,
    signalLost,
    start,
    stop,
  };
}

export type Navigation = ReturnType<typeof useNavigation>;
