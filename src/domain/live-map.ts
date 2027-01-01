import type { Filters } from './filters';
import type { Period } from './location';

/** Point classes used by the live map tiles (their `K` property). */
export const LIVE_STATUS = {
  present: { values: [0, 1], color: '#f59e0b' },
  documented: { values: [2], color: '#22c55e' },
  demolished: { values: [3], color: '#ef4444' },
  monument: { values: [4], color: '#a855f7' },
  museum: { values: [5], color: '#06b6d4' },
} as const;
export type LiveStatus = keyof typeof LIVE_STATUS;
export const LIVE_STATUSES = Object.keys(LIVE_STATUS) as LiveStatus[];

export const WAR_CODES: Record<Period, string[]> = {
  'pre-1914': [
    '14TH_CENTURY_DEFENSE',
    '15TH_CENTURY_DEFENSE',
    '16TH_CENTURY_DEFENSE',
    '17TH_CENTURY_DEFENSE',
    '18TH_CENTURY_DEFENSE',
    '19TH_CENTURY_DEFENSE',
    'NAPOLEONIC',
    'FRENCH_GERMAN',
  ],
  ww1: ['WWI', 'WWI_WWII'],
  interwar: ['INTERBELLUM'],
  ww2: ['WWII', 'WWI_WWII'],
  'cold-war': ['COLD_WAR'],
};

/** Country codes used by the `icon` tile property (builder) and their translation keys. */
const BUILDER_LIST: [code: string, key: string][] = [
  ['de', 'Duitsland'],
  ['nl', 'Nederland'],
  ['fr', 'Frankrijk'],
  ['be', 'België'],
  ['gb', 'Engeland'],
  ['us', 'Amerika'],
  ['ca', 'Canada'],
  ['pl', 'Polen'],
  ['ru', 'Rusland'],
  ['it', 'Italië'],
  ['cz', 'Tsjechië'],
  ['at', 'Oostenrijk'],
  ['ch', 'Zwitserland'],
  ['dk', 'Denemarken'],
  ['no', 'Noorwegen'],
  ['se', 'Zweden'],
  ['fi', 'Finland'],
  ['es', 'Spanje'],
  ['pt', 'Portugal'],
  ['hu', 'Hongarije'],
  ['ro', 'Roemenië'],
  ['bg', 'Bulgarije'],
  ['gr', 'Griekenland'],
  ['tr', 'Turkije'],
  ['lu', 'Luxemburg'],
  ['lv', 'Letland'],
  ['lt', 'Litouwen'],
  ['ee', 'Estland'],
  ['sk', 'Slowakije'],
  ['si', 'Slovenië'],
  ['hr', 'Kroatië'],
  ['rs', 'Serbia'],
  ['ua', 'Oekraïne'],
  ['by', 'Wit-Rusland'],
  ['ie', 'Ierland'],
  ['ddr', 'Oost Duitsland (DDR)'],
  ['jp', 'Japan'],
  ['au', 'Australie'],
  ['nz', 'Nieuw Zeeland'],
  ['navo', 'NAVO'],
  ['jood', 'Joodse gemeenschap'],
];

/** Builders with a flag on the map. */
export const FLAG_CODES = BUILDER_LIST.map(([code]) => code);
export const builderKey = (code: string) =>
  `location_flag_countries.${BUILDER_LIST.find(([c]) => c === code)?.[1] ?? 'onbekend'}` as const;

/** Values of the `type` tile property and their translation keys. */
export const PLACE_TYPES = [
  { value: '', key: 'default.location_types.normal', color: LIVE_STATUS.documented.color },
  { value: 'broken', key: 'default.location_types.broken', color: LIVE_STATUS.demolished.color },
  { value: 'museum', key: 'default.location_types.museum', color: LIVE_STATUS.museum.color },
  { value: 'monument', key: 'default.location_types.monument', color: LIVE_STATUS.monument.color },
] as const;

/** Values of the `war` tile property; an empty string means unknown. */
export const WARS = [
  'WWI',
  'WWII',
  'WWI_WWII',
  'COLD_WAR',
  'INTERBELLUM',
  'NAPOLEONIC',
  'FRENCH_GERMAN',
  '14TH_CENTURY_DEFENSE',
  '15TH_CENTURY_DEFENSE',
  '16TH_CENTURY_DEFENSE',
  '17TH_CENTURY_DEFENSE',
  '18TH_CENTURY_DEFENSE',
  '19TH_CENTURY_DEFENSE',
  '',
] as const;
export const warKey = (war: string) => `default.wars.${war || 'onbekend'}`;

export function statusOf(value: unknown): LiveStatus {
  return (
    LIVE_STATUSES.find((s) => (LIVE_STATUS[s].values as readonly unknown[]).includes(value)) ??
    'present'
  );
}

/**
 * Builds a style-spec filter so the GPU hides points instantly, without any
 * request or re-processing of the ~200k locations.
 */
export function toTileFilter(filters: Filters, visitedIds: readonly number[]): unknown[] | null {
  const clauses: unknown[][] = [];
  const oneOf = (property: string, values: readonly string[]) => {
    if (values.length > 0) {
      clauses.push(['in', ['coalesce', ['get', property], ''], ['literal', [...values]]]);
    }
  };
  oneOf('type', filters.types);
  oneOf('war', filters.wars);
  oneOf('icon', filters.builders);
  if (filters.saved === 'visited' || filters.saved === 'unvisited') {
    const visited = ['in', ['get', 'id'], ['literal', visitedIds]];
    clauses.push(filters.saved === 'visited' ? visited : ['!', visited]);
  }
  return clauses.length > 0 ? ['all', ...clauses] : null;
}
