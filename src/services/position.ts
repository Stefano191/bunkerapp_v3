import * as Location from 'expo-location';

import type { Coordinates } from '@/domain/location';

export type PositionResult =
  | { status: 'ok'; coordinates: Coordinates; accuracyMetres: number | null }
  | { status: 'denied'; canAskAgain: boolean }
  | { status: 'unavailable'; reason: 'services-off' | 'no-fix' };

type PositionApi = Pick<
  typeof Location,
  'hasServicesEnabledAsync' | 'requestForegroundPermissionsAsync' | 'getCurrentPositionAsync'
>;

const TIMEOUT_MS = 20_000;

/**
 * One-shot foreground position. There is deliberately no watching or background
 * tracking: the MVP only needs "where am I now" and distances.
 */
export async function locateOnce(
  api: PositionApi = Location,
  timeoutMs = TIMEOUT_MS,
): Promise<PositionResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (!(await api.hasServicesEnabledAsync())) {
      return { status: 'unavailable', reason: 'services-off' };
    }
    const permission = await api.requestForegroundPermissionsAsync();
    // Web can report "granted: false" without a denial when no fix is available.
    if (permission.status === 'denied') {
      return { status: 'denied', canAskAgain: permission.canAskAgain };
    }
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Timed out')), timeoutMs);
    });
    const { coords } = await Promise.race([
      api.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      timeout,
    ]);
    return {
      status: 'ok',
      coordinates: { latitude: coords.latitude, longitude: coords.longitude },
      accuracyMetres: coords.accuracy,
    };
  } catch {
    return { status: 'unavailable', reason: 'no-fix' };
  } finally {
    clearTimeout(timer);
  }
}
