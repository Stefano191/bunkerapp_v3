import {
  dueAnnouncement,
  isOffRoute,
  measureAlong,
  progressAt,
  snapToRoute,
  type NavRoute,
  type Step,
} from '@/domain/navigation';
import { pickPassing } from '@/features/navigation/passing';
import { phrases } from '@/domain/navigation-phrases';
import { decodePolyline, fetchRoutes, RoutingError } from '@/services/routing';
import { LOCALES } from '@/i18n/format';
import { i18n, type LanguageCode } from '@/i18n/instance';

const phrasesIn = (language: LanguageCode) =>
  phrases(i18n.getFixedT(language), (value) => value.toLocaleString(LOCALES[language]));

/** 0.001° of latitude is about 111 m. */
const north = (steps: number) => ({ latitude: 52 + steps * 0.001, longitude: 5 });
/** North for about 1.1 km, then east. */
const points = [
  ...Array.from({ length: 11 }, (_, i) => north(i)),
  ...Array.from({ length: 5 }, (_, i) => ({ latitude: 52.01, longitude: 5 + (i + 1) * 0.001 })),
];
const along = measureAlong(points);
const step = (values: Partial<Step> & Pick<Step, 'beginIndex'>): Step => ({
  type: 15,
  instruction: 'Turn right onto Dune Road.',
  alert: 'Turn right onto Dune Road.',
  spoken: 'Turn right.',
  metres: 0,
  seconds: 0,
  ...values,
});
const route: NavRoute = {
  points,
  along,
  metres: along.at(-1)!,
  seconds: 150,
  steps: [
    step({ beginIndex: 0, type: 1, metres: along[10], seconds: 100, after: 'Continue.' }),
    step({ beginIndex: 10, type: 10, metres: along[15] - along[10], seconds: 50 }),
    step({ beginIndex: 15, type: 4, spoken: 'You have arrived.' }),
  ],
};

test('tracks the distance to the next turn and the time left', () => {
  const progress = progressAt(route, snapToRoute(route, { latitude: 52.005, longitude: 5.0001 }));

  expect(progress.next).toBe(1);
  expect(progress.snapped.offset).toBeCloseTo(6.8, 0);
  expect(progress.toNext).toBeCloseTo(along[10] / 2, -1);
  expect(progress.remainingSeconds).toBeCloseTo(100, 0);

  const afterTurn = progressAt(route, snapToRoute(route, { latitude: 52.01, longitude: 5.002 }, 9));
  expect(afterTurn.next).toBe(2);
});

test('announces each stage of a turn once, closest wording last', () => {
  const said = new Set<string>();
  const at = (latitude: number) =>
    dueAnnouncement(
      route,
      progressAt(route, snapToRoute(route, { latitude, longitude: 5 })),
      'auto',
      10,
      said,
      phrasesIn('en').withDistance,
    );

  expect(at(52.007)).toBe('In 350 meters, turn right onto Dune Road.');
  expect(at(52.0071)).toBeNull();
  expect(at(52.009)).toBe('In 100 meters, turn right onto Dune Road.');
  expect(at(52.0098)).toBe('Turn right.');
  expect(at(52.00985)).toBeNull();
});

test('phrases distances in the chosen language and keeps road numbers capitalised', () => {
  expect(phrasesIn('nl').withDistance(1480, 'Sla linksaf.')).toBe(
    'Over 1,5 kilometer, sla linksaf.',
  );
  expect(phrasesIn('en').withDistance(312, 'A9 exit.')).toBe('In 300 meters, A9 exit.');
  expect(phrasesIn('pl').withDistance(300, 'Skręć w lewo.')).toBe('Za 300 metrów, skręć w lewo.');
});

test('allows for GPS inaccuracy before calling a position off route', () => {
  expect(isOffRoute(45, 5, 'auto')).toBe(true);
  expect(isOffRoute(45, 40, 'auto')).toBe(false);
  expect(isOffRoute(30, 5, 'pedestrian')).toBe(true);
});

test('points out the nearest place passed, and stays with it until well past', () => {
  const at = (longitude: number) => ({ latitude: 52, longitude });
  const places = [
    { id: 'destination', coordinates: at(5.01) },
    { id: 'near', coordinates: at(5.001) },
    { id: 'nearer', coordinates: at(5.0005) },
  ];
  const pick = (longitude: number, current: string | null, dismissed: string[] = []) =>
    pickPassing(places, at(longitude), at(5.01), 100, current, new Set(dismissed));

  expect(pick(5, null)).toMatchObject({ place: { id: 'nearer' }, others: 1 });
  expect(pick(5, 'near')).toMatchObject({ place: { id: 'near' }, others: 1 });
  expect(pick(5, null, ['nearer'])).toMatchObject({ place: { id: 'near' }, others: 0 });
  // 120 m past: too far to appear, close enough to stay.
  expect(pick(4.99875, null)).toBeNull();
  expect(pick(4.99875, 'nearer')?.place.id).toBe('nearer');
  expect(pick(4.997, 'nearer')).toBeNull();
  // The destination is never pointed out.
  expect(pick(5.01, null)).toBeNull();
});

test('reads routes from the routing service and sends the travel direction', async () => {
  // (52, 5) → (52.001, 5.002) with six decimals.
  expect(decodePolyline('_oydbB_sdpHo}@_|B')).toEqual([
    { latitude: 52, longitude: 5 },
    { latitude: 52.001, longitude: 5.002 },
  ]);
  const fetchImpl = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      trip: {
        summary: { length: 0.176, time: 40 },
        legs: [
          {
            shape: '_oydbB_sdpHo}@_|B',
            maneuvers: [
              { type: 1, instruction: 'Head east.', begin_shape_index: 0, length: 0.176, time: 40 },
              { type: 4, instruction: 'Arrive.', begin_shape_index: 1, length: 0, time: 0 },
            ],
          },
        ],
      },
    }),
  });
  const request = { from: north(0), to: north(1), mode: 'bicycle', language: 'en-US' } as const;

  const [found] = await fetchRoutes({ ...request, heading: 90.4 }, 'https://route.test', fetchImpl);

  expect(found.metres).toBe(176);
  expect(found.steps.map((s) => s.spoken)).toEqual(['Head east.', 'Arrive.']);
  const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
  expect(body).toMatchObject({ costing: 'bicycle', alternates: 0 });
  expect(body.locations[0]).toMatchObject({ heading: 90, heading_tolerance: 60 });

  fetchImpl.mockResolvedValue({ ok: false, status: 400 });
  await expect(fetchRoutes(request, 'https://route.test', fetchImpl)).rejects.toThrow(RoutingError);
});
