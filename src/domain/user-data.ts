import { z } from 'zod';

/** Private, per-user state. Never merged into the public location record. */
export const userRecordSchema = z.object({
  locationId: z.string().min(1),
  favourite: z.boolean(),
  visitedAt: z.iso.datetime().nullable(),
  note: z.string().max(4000),
  /** Needed for conflict resolution once records sync between devices. */
  updatedAt: z.iso.datetime(),
  /** Cached so saved places can be listed offline and without refetching. */
  summary: z
    .object({
      name: z.string(),
      place: z.string(),
      latitude: z.number(),
      longitude: z.number(),
    })
    .optional(),
});

export type UserRecord = z.infer<typeof userRecordSchema>;
export type UserRecords = Readonly<Record<string, UserRecord>>;
export type PlaceSummary = NonNullable<UserRecord['summary']>;

function update(
  records: UserRecords,
  locationId: string,
  now: Date,
  summary: PlaceSummary | undefined,
  change: (record: UserRecord) => Partial<UserRecord>,
): UserRecords {
  const current: UserRecord = records[locationId] ?? {
    locationId,
    favourite: false,
    visitedAt: null,
    note: '',
    updatedAt: now.toISOString(),
  };
  // Cleared records are kept, so that a later sync can tell "removed" from "never set".
  return {
    ...records,
    [locationId]: {
      ...current,
      ...(summary && { summary }),
      ...change(current),
      updatedAt: now.toISOString(),
    },
  };
}

export function toggleFavourite(
  records: UserRecords,
  id: string,
  now = new Date(),
  summary?: PlaceSummary,
): UserRecords {
  return update(records, id, now, summary, (r) => ({ favourite: !r.favourite }));
}

/** Turns "Visited" on, and leaves it as it is when already on. */
export function markVisited(
  records: UserRecords,
  id: string,
  now = new Date(),
  summary?: PlaceSummary,
): UserRecords {
  if (records[id]?.visitedAt) return records;
  return update(records, id, now, summary, () => ({ visitedAt: now.toISOString() }));
}

export function toggleVisited(
  records: UserRecords,
  id: string,
  now = new Date(),
  summary?: PlaceSummary,
): UserRecords {
  return update(records, id, now, summary, (r) => ({
    visitedAt: r.visitedAt ? null : now.toISOString(),
  }));
}
