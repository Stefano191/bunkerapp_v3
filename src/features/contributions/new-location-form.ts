import { newLocationSchema } from '../../../bunkerapp_package/interfaces/new_location/new_location_interface';

import type { NewLocation } from '@/data/remote/contributions';

/** GPS fixes less precise than this are not good enough to place a new point. */
export const MAX_GPS_ACCURACY_METRES = 15;

/** Accepts a decimal comma, as typed on many European keyboards. */
export function parseDegrees(value: string, limit: 90 | 180): number | null {
  const normalised = value.trim().replace(',', '.');
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(normalised)) return null;
  const degrees = Number(normalised);
  return Math.abs(degrees) <= limit ? degrees : null;
}

/** Reads "52.1, 4.3" as typed or pasted from another map; decimal commas work too. */
export function parsePosition(text: string): { latitude: number; longitude: number } | null {
  let parts = text.trim().split(/\s*;\s*|,\s+|\s+/);
  if (parts.length === 1) parts = parts[0].split(',');
  if (parts.length !== 2) return null;
  const latitude = parseDegrees(parts[0], 90);
  const longitude = parseDegrees(parts[1], 180);
  return latitude === null || longitude === null ? null : { latitude, longitude };
}

export type Draft = {
  latitude: string;
  longitude: string;
  name: string;
  description: string;
  war: string | null;
  builder: string | null;
  type: string | null;
};

export type DraftCheck =
  | { place: NewLocation; missing?: undefined }
  | { place?: undefined; missing: ('position' | 'name' | 'description' | 'war' | 'builder' | 'type')[] };

/** Text limits come from the schema shared with the server. */
export function checkDraft(draft: Draft): DraftCheck {
  const latitude = parseDegrees(draft.latitude, 90);
  const longitude = parseDegrees(draft.longitude, 180);
  const name = draft.name.trim();
  const description = draft.description.trim();
  const { war, builder, type } = draft;
  const position = latitude !== null && longitude !== null;
  const nameOk = newLocationSchema.shape.name.safeParse(name).success;
  const descriptionOk = newLocationSchema.shape.description.safeParse(description).success;

  if (position && nameOk && descriptionOk && war !== null && builder !== null && type !== null) {
    return { place: { latitude, longitude, name, description, war, builder, type } };
  }
  const missing: NonNullable<DraftCheck['missing']> = [];
  if (!position) missing.push('position');
  if (!nameOk) missing.push('name');
  if (!descriptionOk) missing.push('description');
  if (war === null) missing.push('war');
  if (builder === null) missing.push('builder');
  if (type === null) missing.push('type');
  return { missing };
}
