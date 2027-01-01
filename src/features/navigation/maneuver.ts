import type { TFunction } from 'i18next';

import type { IconName } from '@/components/icon';

/** Icon for a Valhalla maneuver type. */
export function maneuverIcon(type: number): IconName {
  switch (type) {
    case 4:
    case 5:
    case 6:
      return 'flag';
    case 9:
    case 18:
    case 20:
    case 23:
      return 'slightRight';
    case 10:
      return 'turnRight';
    case 11:
      return 'sharpRight';
    case 12:
      return 'uturnRight';
    case 13:
      return 'uturnLeft';
    case 14:
      return 'sharpLeft';
    case 15:
      return 'turnLeft';
    case 16:
    case 19:
    case 21:
    case 24:
      return 'slightLeft';
    case 25:
    case 37:
    case 38:
      return 'merge';
    case 26:
    case 27:
      return 'roundabout';
    case 28:
    case 29:
      return 'ferry';
    default:
      return 'straight';
  }
}

export function formatDuration(seconds: number, t: TFunction): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return t('app.nav.minutes', { minutes });
  return t('app.nav.hours', {
    hours: Math.floor(minutes / 60),
    minutes: String(minutes % 60).padStart(2, '0'),
  });
}

export function arrivalTime(seconds: number): string {
  const at = new Date(Date.now() + seconds * 1000);
  return `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
}
