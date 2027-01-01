import * as Location from 'expo-location';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { env } from '@/config/env';
import { distanceMetres } from '@/domain/geo';
import type { Coordinates } from '@/domain/location';
import { walkingRoute, type Route } from '@/services/directions';

export type GuideTarget = { id: string; name: string; coordinates: Coordinates };

/** A new route is requested once the user has moved this far from the last request. */
const REROUTE_METRES = 150;
/** This close to the place, with a position this good, you have arrived. */
const ARRIVE_METRES = 20;
const ARRIVE_ACCURACY = 40;

/**
 * Follows the position while the app is open and draws the way to one place.
 * Foreground only: nothing is tracked in the background.
 */
export function useGuide(onPosition: (coordinates: Coordinates) => void) {
  const { t } = useTranslation();
  const [target, setTarget] = useState<GuideTarget | null>(null);
  const [route, setRoute] = useState<{ id: string; route: Route } | null>(null);
  const [problem, setProblem] = useState<{ id: string; message: string } | null>(null);
  const [arrivedAt, setArrivedAt] = useState<string | null>(null);
  const report = useRef(onPosition);
  useEffect(() => {
    report.current = onPosition;
  });

  useEffect(() => {
    if (!target) return;
    let stopped = false;
    let subscription: Location.LocationSubscription | undefined;
    let routedFrom: Coordinates | null = null;
    const fail = (message: string) => !stopped && setProblem({ id: target.id, message });

    async function start() {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status === 'denied') return fail('app.errors.guidePermission');
      subscription = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, distanceInterval: 5 },
        ({ coords }) => {
          if (stopped) return;
          const here = { latitude: coords.latitude, longitude: coords.longitude };
          setProblem(null);
          report.current(here);
          if (
            distanceMetres(here, target!.coordinates) <= ARRIVE_METRES &&
            (coords.accuracy ?? 0) <= ARRIVE_ACCURACY
          ) {
            setArrivedAt(target!.id);
          }
          if (!routedFrom || distanceMetres(routedFrom, here) > REROUTE_METRES) {
            routedFrom = here;
            walkingRoute(here, target!.coordinates, env.mapboxToken).then((next) => {
              if (!stopped && next) setRoute({ id: target!.id, route: next });
            });
          }
        },
      );
      // Stopped while the subscription was being set up.
      if (stopped) subscription.remove();
    }

    start().catch(() => fail('app.errors.notFollowed'));
    return () => {
      stopped = true;
      subscription?.remove();
    };
  }, [target]);

  return {
    target,
    start: (next: GuideTarget) => {
      setArrivedAt(null);
      setTarget(next);
    },
    stop: () => setTarget(null),
    /** Whether the place being guided to has been reached. */
    arrived: target !== null && arrivedAt === target.id,
    /** Only the route and problem belonging to the current target. */
    route: target && route?.id === target.id ? route.route : null,
    problem: target && problem?.id === target.id ? t(problem.message) : null,
  };
}

export type Guide = ReturnType<typeof useGuide>;
