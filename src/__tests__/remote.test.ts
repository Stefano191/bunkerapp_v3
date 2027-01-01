import { ApiError, createRemoteApi, signIn } from '@/data/remote/api';
import { decodeStoredText, fromLiveId, htmlToText, parseCoordinates } from '@/data/remote/mappers';
import { EMPTY_FILTERS } from '@/domain/filters';
import { toTileFilter } from '@/domain/live-map';
import { buildServerStyle } from '@/features/map/server-style';

const reply = (body: unknown, status = 200) =>
  ({
    ok: status < 400,
    status,
    json: async () => body,
    text: async () => String(body),
  }) as Response;

// Synthetic reply in the server's shape; not a real record.
const RECORD = {
  location: {
    id: 7,
    updatenaam: 'Test &amp; <b>Bunker</b>',
    updatedir: 'items/1/2/u-7/',
    updatetekst: 'Regel 1<br>Regel&nbsp;2<script>alert(1)</script>',
    updatetekstEN: '',
    war: 'WWI_WWII',
    builder: 'de',
    coordinates: '52.5, 4.25',
    soorticon: 'broken',
  },
  locationMenu: { menunaam: 'W.N._12_H' },
  locationCity: { cityname: 'Testdorp' },
  locationCountry: null,
  locationInformation: { information: [] },
  locationImages: { images: ['items/1/2/u-7/a b.jpg'], numberOfImages: 1 },
};

test('signs in with the session token the server returns as text', async () => {
  const fetchImpl = jest.fn(async () => reply('aaa.bbb.ccc'));

  await expect(signIn('https://api.test', 'me', 'secret', fetchImpl)).resolves.toBe('aaa.bbb.ccc');
  await expect(
    signIn('https://api.test', 'me', 'wrong', async () => reply('nope', 401)),
  ).rejects.toThrow('Username or password is incorrect.');
});

test('maps a server record to plain, honest domain data', async () => {
  const fetchImpl = jest.fn(async () => reply(RECORD));
  const api = createRemoteApi({ baseUrl: 'https://api.test', token: 't', fetchImpl });

  const { location, extras } = await api.location(7);

  expect(location).toMatchObject({
    id: 'hwt-7',
    name: 'Test & Bunker',
    description: 'Regel 1\nRegel 2',
    condition: 'demolished',
    periods: ['ww1', 'ww2'],
    coordinates: { latitude: 52.5, longitude: 4.25 },
  });
  expect(location.photos[0].uri).toBe(
    'https://api.test/location_service/api/images/items/1/2/u-7/a%20b.jpg',
  );
  expect(extras).toMatchObject({ areaName: 'W.N. 12 H' });
  // Only the place itself: slow extras never hold it back.
  await api.location(7);
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});

test('asks for each round photo only once', async () => {
  const fetchImpl = jest.fn(async (url: RequestInfo | URL) =>
    reply(
      new URL(String(url)).searchParams
        .get('ids')!
        .split(',')
        .map((id) => ({ id: Number(id), image: id === '2' ? null : `items/${id}.jpg` })),
    ),
  );
  const api = createRemoteApi({ baseUrl: 'https://api.test', token: 't', fetchImpl });

  const [first, second] = await Promise.all([api.photoPaths([1, 2]), api.photoPaths([2, 3])]);

  expect([...first]).toEqual([
    [1, 'images/items/1.jpg'],
    [2, null],
  ]);
  expect(second.get(3)).toBe('images/items/3.jpg');
  expect(fetchImpl.mock.calls.map(([url]) => String(url).split('ids=')[1])).toEqual(['1,2', '3']);
});

test('ends the session when the server rejects the token', async () => {
  const onUnauthorized = jest.fn();
  const api = createRemoteApi({
    baseUrl: 'https://api.test',
    token: 'old',
    onUnauthorized,
    fetchImpl: async () => reply('Unauthorized', 401),
  });

  await expect(api.news()).rejects.toBeInstanceOf(ApiError);
  expect(onUnauthorized).toHaveBeenCalled();
});

test('reports unexpected data instead of passing it on', async () => {
  const api = createRemoteApi({
    baseUrl: 'https://api.test',
    token: 't',
    fetchImpl: async () => reply({ unexpected: true }),
  });

  await expect(api.news()).rejects.toThrow('unexpected format');
});

test('rejects malformed ids and coordinates, and leaves odd entities alone', () => {
  expect(parseCoordinates('91, 0')).toBeNull();
  expect(parseCoordinates(', ')).toBeNull();
  expect(fromLiveId('hwt-12')).toBe(12);
  expect(fromLiveId('hwt-1/../x')).toBeNull();
  expect(fromLiveId('demo-duinrand-bunker')).toBeNull();
  expect(htmlToText('&#99999999; &unknown; &#x41;')).toBe('&#99999999; &unknown; A');
});

test('decodes base64 descriptions without garbling ordinary words', () => {
  const utf8 = 'PHA+R2VzY2jDvHR6IGJ1bmtlcjwvcD4=';
  const latin1 = 'PHA+Q2Fm6SBkYWFyPC9wPg==';

  expect(decodeStoredText(utf8)).toBe('<p>Geschütz bunker</p>');
  expect(decodeStoredText(latin1)).toBe('<p>Café daar</p>');
  expect(decodeStoredText('Verwoest')).toBe('Verwoest');
  expect(decodeStoredText('Een gewone zin.')).toBe('Een gewone zin.');
});

test('turns filters into a GPU filter for the server tiles', () => {
  expect(toTileFilter(EMPTY_FILTERS, [1])).toBeNull();
  expect(
    toTileFilter(
      { ...EMPTY_FILTERS, types: ['broken'], wars: ['WWII', ''], saved: 'unvisited' },
      [1, 2],
    ),
  ).toEqual([
    'all',
    ['in', ['coalesce', ['get', 'type'], ''], ['literal', ['broken']]],
    ['in', ['coalesce', ['get', 'war'], ''], ['literal', ['WWII', '']]],
    ['!', ['in', ['get', 'id'], ['literal', [1, 2]]]],
  ]);
});

test('renders the server style with the app tiles and no Google imagery', () => {
  const server = {
    version: 8,
    sources: {
      sat: { type: 'raster', tiles: ['https://mt0.google.com/vt/x={x}&y={y}&z={z}'] },
      streets: { type: 'vector', url: 'mapbox://mapbox.mapbox-streets-v8' },
      'map-markers': { type: 'vector', tiles: ['api/map/tilesets/updates/{z}/{x}/{y}'] },
    },
    layers: [
      { id: 'sat', type: 'raster', source: 'sat' },
      { id: 'sky', type: 'sky' },
      { id: 'markers-circle', type: 'circle', source: 'map-markers', filter: ['>', ['pitch'], 1] },
      {
        id: 'legacy',
        type: 'circle',
        source: 'map-markers',
        paint: {
          'circle-radius': { base: 0.5, stops: [[1, 1], [10, 4]] },
          'circle-stroke-color': { property: 'K', type: 'exponential', stops: [[0, 'red'], [5, 'blue']] },
        },
      },
    ],
  };
  const fallback = { version: 8 as const, sources: {}, layers: [] };

  const withToken = buildServerStyle(server, {
    apiUrl: 'https://api.test',
    mapboxToken: 'pk.x',
    fallback,
  });
  const open = buildServerStyle(server, { apiUrl: 'https://api.test', fallback });

  expect(withToken.overlays.sources['map-markers']).toMatchObject({
    tiles: ['https://api.test/tilesets_service/update_tiles/283/{z}/{x}/{y}'],
  });
  expect(JSON.stringify(withToken.base)).not.toContain('google');
  expect(withToken.base.layers.map((l) => l.id)).toEqual(['sat']);
  expect(withToken.overlays.layers[0].filter).toEqual(['>', 0, 1]);
  // React Native reads expressions only.
  const radius = withToken.overlays.layers[1].paint as Record<string, unknown>;
  expect(Array.isArray(radius['circle-radius'])).toBe(true);
  expect(Array.isArray(radius['circle-stroke-color'])).toBe(true);
  expect(open.base).toBe(fallback);
});
