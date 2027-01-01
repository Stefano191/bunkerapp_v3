import { userRecordSchema, type UserRecord, type UserRecords } from '@/domain/user-data';

/** The subset of AsyncStorage the app relies on. */
export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export const USER_DATA_KEY = 'historicalwartracker.user-records.v1';
export const USER_DATA_BACKUP_KEY = `${USER_DATA_KEY}.unreadable`;

export type LoadedUserRecords = { records: UserRecords; recovered: boolean };

export function createUserDataRepository(store: KeyValueStore) {
  let queue: Promise<unknown> = Promise.resolve();

  return {
    /** Rejects when storage itself fails, so callers never overwrite data they could not read. */
    async load(): Promise<LoadedUserRecords> {
      const raw = await store.getItem(USER_DATA_KEY);
      if (raw === null) return { records: {}, recovered: false };

      const records: Record<string, UserRecord> = {};
      let damaged = false;
      try {
        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed)) throw new Error('Not a list');
        for (const item of parsed) {
          const result = userRecordSchema.safeParse(item);
          if (result.success) records[result.data.locationId] = result.data;
          else damaged = true;
        }
      } catch {
        damaged = true;
      }
      // Keep the original before the next save replaces it.
      if (damaged) await store.setItem(USER_DATA_BACKUP_KEY, raw);
      return { records, recovered: damaged };
    },

    /** Writes are serialised so an older save can never land after a newer one. */
    save(records: UserRecords): Promise<void> {
      const value = JSON.stringify(Object.values(records));
      const write = queue.then(() => store.setItem(USER_DATA_KEY, value));
      queue = write.catch(() => undefined);
      return write;
    },
  };
}

export type UserDataRepository = ReturnType<typeof createUserDataRepository>;
