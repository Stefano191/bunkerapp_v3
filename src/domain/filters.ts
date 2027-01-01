export type SavedFilter = 'all' | 'visited' | 'unvisited';

export type Filters = {
  query: string;
  saved: SavedFilter;
  /** Values of the server's tile properties; empty means "no restriction". */
  types: readonly string[];
  wars: readonly string[];
  builders: readonly string[];
};

export const EMPTY_FILTERS: Filters = {
  query: '',
  saved: 'all',
  types: [],
  wars: [],
  builders: [],
};

export function normalizeText(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function toggleValue<T>(values: readonly T[], value: T): T[] {
  return values.includes(value) ? values.filter((v) => v !== value) : [...values, value];
}

/** The same rules as the map's tile filter, for places that come as a list. */
export function matchesFilters(
  place: { type: string; war: string; builder: string },
  visited: boolean,
  filters: Filters,
): boolean {
  const oneOf = (values: readonly string[], value: string) =>
    values.length === 0 || values.includes(value);
  return (
    oneOf(filters.types, place.type) &&
    oneOf(filters.wars, place.war) &&
    oneOf(filters.builders, place.builder) &&
    (filters.saved === 'all' || visited === (filters.saved === 'visited'))
  );
}

export function countActiveFilters(filters: Filters): number {
  return (
    filters.types.length +
    filters.wars.length +
    filters.builders.length +
    (filters.saved === 'all' ? 0 : 1)
  );
}
