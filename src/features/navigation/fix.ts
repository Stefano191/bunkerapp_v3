import type { LocationObject } from 'expo-location';

export type Fix = {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  /** Metres per second. */
  speed: number;
  /** Direction of travel, when the device is moving and knows it. */
  course: number | null;
};

export type Notification = { title: string; body: string };

export function toFix({ coords }: LocationObject): Fix {
  const speed = Math.max(0, coords.speed ?? 0);
  return {
    latitude: coords.latitude,
    longitude: coords.longitude,
    accuracy: coords.accuracy,
    speed,
    course: speed > 1 && coords.heading !== null && coords.heading >= 0 ? coords.heading : null,
  };
}
