import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { toggleFavourite, toggleVisited } from '@/domain/user-data';
import '@/i18n/instance';
import { UserDataProvider, useUserData } from '@/state/user-data';
import {
  createUserDataRepository,
  USER_DATA_BACKUP_KEY,
  USER_DATA_KEY,
  type KeyValueStore,
} from '@/storage/user-data-repository';

jest.mock('@react-native-async-storage/async-storage', () => ({}));

function memoryStore(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: jest.fn(async (key: string) => values.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => void values.set(key, value)),
  };
}

const renderUserData = (store: KeyValueStore) =>
  renderHook(() => useUserData(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <UserDataProvider store={store}>{children}</UserDataProvider>
    ),
  });

test('visited and favourite survive an app restart', async () => {
  const store = memoryStore();
  const first = await renderUserData(store);
  await waitFor(() => expect(first.result.current.ready).toBe(true));

  await act(async () => {
    first.result.current.toggleFavourite('a');
    first.result.current.toggleVisited('a');
  });
  await first.unmount();
  const second = await renderUserData(store);

  await waitFor(() => expect(second.result.current.ready).toBe(true));
  expect(second.result.current.records.a.favourite).toBe(true);
  expect(second.result.current.records.a.visitedAt).not.toBeNull();
});

test('turning an action off keeps a record for later sync', () => {
  const on = toggleVisited(toggleFavourite({}, 'a'), 'a');
  const off = toggleVisited(toggleFavourite(on, 'a'), 'a');

  expect(off.a).toMatchObject({ favourite: false, visitedAt: null });
});

test('never overwrites data that could not be read', async () => {
  const store = memoryStore();
  store.getItem.mockRejectedValue(new Error('disk'));
  const { result } = await renderUserData(store);
  await waitFor(() => expect(result.current.warning).toMatch(/cannot be read/));

  await act(async () => result.current.toggleFavourite('a'));

  expect(result.current.records.a.favourite).toBe(true);
  expect(store.setItem).not.toHaveBeenCalled();
});

test('warns when a change cannot be saved', async () => {
  const store = memoryStore();
  store.setItem.mockRejectedValue(new Error('quota'));
  const { result } = await renderUserData(store);
  await waitFor(() => expect(result.current.ready).toBe(true));

  await act(async () => result.current.toggleFavourite('a'));

  await waitFor(() => expect(result.current.warning).toMatch(/could not be saved/));
});

test('backs up damaged data before continuing', async () => {
  const store = memoryStore({ [USER_DATA_KEY]: '{not json' });

  const loaded = await createUserDataRepository(store).load();

  expect(loaded).toEqual({ records: {}, recovered: true });
  expect(store.values.get(USER_DATA_BACKUP_KEY)).toBe('{not json');
});
