/**
 * Visits made while travelling, waiting to be sent to the account. Bunkers are often
 * out of signal, so they stay on the device until the server has them.
 */
import { z } from 'zod';

import type { KeyValueStore } from '@/storage/user-data-repository';

import { ApiError } from './remote/api';

const visitSchema = z.object({ id: z.number().int().positive(), at: z.iso.datetime() });
export type QueuedVisit = z.infer<typeof visitSchema>;

/** The server said no to this visit itself, so trying again cannot help. */
const refused = (error: unknown) =>
  error instanceof ApiError &&
  error.status !== undefined &&
  error.status >= 400 &&
  error.status < 500 &&
  ![401, 403, 408, 429].includes(error.status);

export function createVisitQueue(
  store: KeyValueStore,
  key: string,
  send: (visit: QueuedVisit) => Promise<void>,
) {
  let writes: Promise<unknown> = Promise.resolve();
  let sending: Promise<void> | null = null;

  const read = async (): Promise<QueuedVisit[]> => {
    try {
      return z.array(visitSchema).parse(JSON.parse((await store.getItem(key)) ?? '[]'));
    } catch {
      return [];
    }
  };
  // One change at a time, so two visits at once cannot overwrite each other.
  const change = (edit: (visits: QueuedVisit[]) => QueuedVisit[]) => {
    writes = writes
      .then(async () => store.setItem(key, JSON.stringify(edit(await read()))))
      .catch(() => undefined);
    return writes;
  };

  /** Sends what is waiting, oldest first, until one cannot be sent now. */
  const flush = (): Promise<void> => {
    sending ??= (async () => {
      await writes;
      for (;;) {
        const [visit] = await read();
        if (!visit) return;
        try {
          await send(visit);
        } catch (error) {
          if (!refused(error)) return;
        }
        await change((visits) => visits.filter((v) => v.id !== visit.id));
        // Storage that cannot be written must not make this go round for ever.
        if ((await read())[0]?.id === visit.id) return;
      }
    })().finally(() => {
      sending = null;
    });
    return sending;
  };

  return {
    flush,
    async add(visit: QueuedVisit) {
      await change((visits) =>
        visits.some((v) => v.id === visit.id) ? visits : [...visits, visit],
      );
      // A run under way may have finished looking before this was added.
      await sending;
      await flush();
    },
  };
}
