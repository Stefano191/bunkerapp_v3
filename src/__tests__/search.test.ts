import { matchesFilters, EMPTY_FILTERS } from '@/domain/filters';
import { HISTORY_LIMIT, withSearch } from '@/features/explore/use-search-history';
import { findAddresses } from '@/services/geocoding';

jest.mock('@react-native-async-storage/async-storage', () => ({}));

test('keeps recent searches newest first, once each and not too many', () => {
  expect(withSearch(['Grebbe', 'Rhenen'], ' rhenen ')).toEqual(['rhenen', 'Grebbe']);
  expect(withSearch(['Grebbe'], 'a')).toEqual(['Grebbe']);
  const many = Array.from({ length: HISTORY_LIMIT }, (_, i) => `place ${i}`);
  expect(withSearch(many, 'new')).toEqual(['new', ...many.slice(0, -1)]);
});

test('turns an address into coordinates, longitude first in the reply', async () => {
  const fetchImpl = jest.fn(
    async (_url: string) =>
      ({
        ok: true,
        json: async () => ({
          features: [
            {
              id: 'a',
              geometry: { coordinates: [5.59, 51.955] },
              properties: {
                feature_type: 'street',
                name: 'Grebbeweg',
                place_formatted: 'Rhenen, Nederland',
              },
            },
          ],
        }),
      }) as Response,
  );
  const near = { latitude: 52, longitude: 5 };
  const ask = (token?: string) =>
    findAddresses('Grebbeweg', {
      near,
      language: 'nl',
      token,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

  await expect(ask('')).resolves.toEqual([]);
  expect(fetchImpl).not.toHaveBeenCalled();
  await expect(ask('key')).resolves.toEqual([
    {
      id: 'a',
      name: 'Grebbeweg',
      detail: 'Rhenen, Nederland',
      coordinates: { latitude: 51.955, longitude: 5.59 },
      zoom: 15,
    },
  ]);
  expect(fetchImpl.mock.calls[0][0]).toContain('proximity=5%2C52');
});

test('filters listed places as the map filters its tiles', () => {
  const place = { type: 'museum', war: 'WWII', builder: 'nl' };
  const keep = (filters: Partial<typeof EMPTY_FILTERS>, visited = false) =>
    matchesFilters(place, visited, { ...EMPTY_FILTERS, ...filters });

  expect(keep({})).toBe(true);
  expect(keep({ types: ['museum'], wars: ['WWII'], builders: ['nl', 'de'] })).toBe(true);
  expect(keep({ wars: ['WWI'] })).toBe(false);
  expect(keep({ saved: 'visited' })).toBe(false);
  expect(keep({ saved: 'visited' }, true)).toBe(true);
});
