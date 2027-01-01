/** Location stream for navigation. Browsers use the plain watcher. */
import * as Location from 'expo-location';

import { toFix, type Fix, type Notification } from './fix';

/** Browsers need nothing before following. */
export async function prepareFeed(): Promise<void> {}

export async function followPosition(
  onFix: (fix: Fix) => void,
  _notification: Notification,
): Promise<() => void> {
  const subscription = await Location.watchPositionAsync(
    { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 },
    (location) => onFix(toFix(location)),
  );
  return () => subscription.remove();
}
