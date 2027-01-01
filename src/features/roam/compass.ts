/** The compass: the device's own, or the browser's where it has one. */
import * as Location from 'expo-location';
import { Platform } from 'react-native';

type Orientation = DeviceOrientationEvent & { webkitCompassHeading?: number };

/** Calls `onHeading` with degrees from north; returns how to stop. */
export async function watchCompass(onHeading: (degrees: number) => void): Promise<() => void> {
  if (Platform.OS !== 'web') {
    const subscription = await Location.watchHeadingAsync(({ trueHeading, magHeading }) =>
      onHeading(trueHeading >= 0 ? trueHeading : magHeading),
    );
    return () => subscription.remove();
  }
  const listen = (event: Event) => {
    const { alpha, absolute, webkitCompassHeading } = event as Orientation;
    if (webkitCompassHeading !== undefined) onHeading(webkitCompassHeading);
    // Computers without a compass report no angle.
    else if (alpha !== null && absolute) onHeading((360 - alpha) % 360);
  };
  window.addEventListener('deviceorientationabsolute', listen);
  window.addEventListener('deviceorientation', listen);
  return () => {
    window.removeEventListener('deviceorientationabsolute', listen);
    window.removeEventListener('deviceorientation', listen);
  };
}
