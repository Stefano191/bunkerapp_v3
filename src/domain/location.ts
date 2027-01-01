import type { TFunction } from 'i18next';

export type Category = 'museum' | 'memorial' | 'site';

export const PERIODS = ['pre-1914', 'ww1', 'interwar', 'ww2', 'cold-war'] as const;
export type Period = (typeof PERIODS)[number];

export type Coordinates = { latitude: number; longitude: number };
export type SourceAttribution = { title: string; url?: string };
export type Photo = { id: string; uri: string };

/** A place on bunkerapp.nl. */
export type HistoricalLocation = {
  id: string;
  name: string;
  category: Category;
  /** Empty means unknown; never guess a period. */
  periods: Period[];
  coordinates: Coordinates;
  country?: string;
  locality?: string;
  description?: string;
  /** Country code of whoever had it built. */
  builder?: string;
  condition: 'demolished' | 'unknown';
  sources: SourceAttribution[];
  photos: Photo[];
};

export function describePlace(
  location: Pick<HistoricalLocation, 'locality' | 'country'>,
  t: TFunction,
): string {
  const parts = [location.locality, location.country].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : t('app.place.placeNotRecorded');
}

export function describePeriods(periods: readonly Period[], t: TFunction): string {
  return periods.length > 0
    ? periods.map((p) => t(`app.periods.${p}`)).join(', ')
    : t('app.periods.unknown');
}
