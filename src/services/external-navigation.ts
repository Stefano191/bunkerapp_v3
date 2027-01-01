import { Linking, Platform } from 'react-native';

import type { Coordinates } from '@/domain/location';

export type NavigationPlatform = 'ios' | 'android' | 'web';

export function webDirectionsUrl({ latitude, longitude }: Coordinates): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;
}

/** Turn-by-turn navigation is handed to another app; we only pass the destination. */
export function directionsUrl(
  platform: NavigationPlatform,
  coordinates: Coordinates,
  name: string,
): string {
  const point = `${coordinates.latitude},${coordinates.longitude}`;
  switch (platform) {
    case 'ios':
      return `https://maps.apple.com/?daddr=${point}`;
    case 'android':
      // Parentheses delimit the label in geo: URIs, so remove any in the name.
      return `geo:${point}?q=${point}(${encodeURIComponent(name.replace(/[()]/g, ' '))})`;
    case 'web':
      return webDirectionsUrl(coordinates);
  }
}

/** Rejects only if neither the platform maps app nor the web fallback can be opened. */
export async function openDirections(coordinates: Coordinates, name: string): Promise<void> {
  const platform = Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web';
  try {
    await Linking.openURL(directionsUrl(platform, coordinates, name));
  } catch {
    await Linking.openURL(webDirectionsUrl(coordinates));
  }
}
