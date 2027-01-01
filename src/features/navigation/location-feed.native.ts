/**
 * Location stream for navigation that keeps running with the screen off, through a
 * foreground service with a visible notification. Ordinary watchers stop in the
 * background. Imported by the root layout so the task is defined at start-up.
 */
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { PermissionsAndroid, Platform } from 'react-native';

import { toFix, type Fix, type Notification } from './fix';

const TASK = 'historicalwartracker.navigation';

let listener: ((fix: Fix) => void) | null = null;

const stopTask = () => Location.stopLocationUpdatesAsync(TASK).catch(() => undefined);

/** Android 13 and later only show the navigation notification with permission. */
export async function prepareFeed(): Promise<void> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return;
  await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(
    () => undefined,
  );
}

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
  // Left over from a session that did not end cleanly.
  if (!listener) return void (await stopTask());
  const latest = error ? undefined : data.locations.at(-1);
  if (latest) listener(toFix(latest));
});

const OPTIONS = {
  accuracy: Location.Accuracy.BestForNavigation,
  timeInterval: 1000,
  distanceInterval: 0,
} as const;

export async function followPosition(
  onFix: (fix: Fix) => void,
  notification: Notification,
): Promise<() => void> {
  listener = onFix;
  const stop = (end: () => void, shared = false) => () => {
    // A newer session may have taken over the listener, and with it the service.
    const taken = listener !== null && listener !== onFix;
    if (listener === onFix) listener = null;
    if (!(shared && taken)) end();
  };
  try {
    await Location.startLocationUpdatesAsync(TASK, {
      ...OPTIONS,
      activityType: Location.ActivityType.OtherNavigation,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: notification.title,
        notificationBody: notification.body,
        notificationColor: '#2f6b57',
        killServiceOnDestroy: true,
      },
    });
    return stop(stopTask, true);
  } catch {
    // Without the service, guidance still works while the app is on screen.
    const subscription = await Location.watchPositionAsync(OPTIONS, (l) => onFix(toFix(l)));
    return stop(() => subscription.remove());
  }
}
