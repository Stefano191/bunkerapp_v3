/** Records places visited while travelling, on the device and on the account. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNetworkState } from 'expo-network';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import type { RemoteApi } from '@/data/remote/api';
import { setVisited } from '@/data/remote/contributions';
import { fromLiveId } from '@/data/remote/mappers';
import { createVisitQueue } from '@/data/visit-queue';
import type { Coordinates } from '@/domain/location';
import { useExplore } from '@/state/explore';
import { useSession } from '@/state/session';
import { useUserData } from '@/state/user-data';

const queues = new WeakMap<RemoteApi, ReturnType<typeof createVisitQueue>>();

function queueFor(api: RemoteApi, username: string | null) {
  let queue = queues.get(api);
  if (!queue) {
    queue = createVisitQueue(
      AsyncStorage,
      // Kept per account, so a visit never reaches someone else's.
      `historicalwartracker.visits:${username ?? ''}`,
      ({ id, at }) => setVisited(api, id, new Date(at), 'gps'),
    );
    queues.set(api, queue);
  }
  return queue;
}

export type VisitedPlace = {
  id: string;
  name: string;
  place?: string;
  coordinates: Coordinates;
};

/** Marks a place as visited. Safe to call again for the same place. */
export function useRecordVisit() {
  const { api, username } = useSession();
  const { markVisited } = useUserData();
  return ({ id, name, place = '', coordinates }: VisitedPlace) => {
    markVisited(id, { name, place, ...coordinates });
    const locationId = fromLiveId(id);
    if (api && locationId !== null) {
      queueFor(api, username).add({ id: locationId, at: new Date().toISOString() });
    }
  };
}

/**
 * Sends waiting visits on start, on returning to the app and when back online, and
 * counts reaching a place being guided to as visiting it. Renders nothing.
 */
export function VisitTracking() {
  const { api, username } = useSession();
  const { isConnected } = useNetworkState();
  useEffect(() => {
    if (!api || isConnected === false) return;
    queueFor(api, username).flush();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') queueFor(api, username).flush();
    });
    return () => subscription.remove();
  }, [api, username, isConnected]);

  const { guide } = useExplore();
  const record = useRecordVisit();
  const reached = guide.arrived ? guide.target : null;
  useEffect(() => {
    if (reached) record(reached);
    // Once for each place reached.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reached?.id]);
  return null;
}
