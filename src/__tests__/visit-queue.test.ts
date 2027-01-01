import { ApiError } from '@/data/remote/api';
import { createVisitQueue } from '@/data/visit-queue';

function memory() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => void data.set(key, value),
  };
}
const at = '2027-01-01T10:00:00.000Z';

test('visits wait on the device until the server has them', async () => {
  const storage = memory();
  let online = false;
  const send = jest.fn(async (_visit: { id: number }) => {
    if (!online) throw new ApiError('offline');
  });
  const queue = createVisitQueue(storage, 'q', send);
  await queue.add({ id: 1, at });
  await queue.add({ id: 1, at });
  await queue.add({ id: 2, at });
  expect(JSON.parse(storage.data.get('q')!)).toHaveLength(2);

  online = true;
  send.mockClear();
  // As after the app is started again.
  await createVisitQueue(storage, 'q', send).flush();
  expect(send.mock.calls.map(([visit]) => visit.id)).toEqual([1, 2]);
  expect(storage.data.get('q')).toBe('[]');
});

test('a visit the server refuses does not hold back the others', async () => {
  const storage = memory();
  const send = jest.fn(async ({ id }: { id: number }) => {
    if (id === 1) throw new ApiError('unknown', 404);
  });
  const queue = createVisitQueue(storage, 'q', send);
  await Promise.all([queue.add({ id: 1, at }), queue.add({ id: 2, at })]);
  expect(storage.data.get('q')).toBe('[]');
  expect(send).toHaveBeenCalledWith({ id: 2, at });
});
