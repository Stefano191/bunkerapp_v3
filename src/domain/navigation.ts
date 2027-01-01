/** Turn-by-turn logic: where on the route the user is and what comes next. */
import { distanceMetres } from './geo';
import type { Coordinates } from './location';

export type TravelMode = 'auto' | 'bicycle' | 'pedestrian';

export type Step = {
  /** Valhalla maneuver type. */
  type: number;
  instruction: string;
  /** Said well ahead of the maneuver. */
  alert: string;
  /** Said at the maneuver. */
  spoken: string;
  /** Said after it, such as "Continue for 2 km". */
  after?: string;
  street?: string;
  roundaboutExit?: number;
  /** Index into the route points where the maneuver happens. */
  beginIndex: number;
  /** Travel from this maneuver to the next. */
  metres: number;
  seconds: number;
};

export type NavRoute = {
  points: Coordinates[];
  /** Metres travelled along the route at each point. */
  along: number[];
  /** The first step is the departure, the last one the destination. */
  steps: Step[];
  metres: number;
  seconds: number;
};

export function measureAlong(points: readonly Coordinates[]): number[] {
  const along = [0];
  for (let i = 1; i < points.length; i++) {
    along.push(along[i - 1] + distanceMetres(points[i - 1], points[i]));
  }
  return along;
}

/** Compass bearing from one point to another, 0–360. */
export function bearingBetween(a: Coordinates, b: Coordinates): number {
  const rad = Math.PI / 180;
  const dLon = (b.longitude - a.longitude) * rad;
  const y = Math.sin(dLon) * Math.cos(b.latitude * rad);
  const x =
    Math.cos(a.latitude * rad) * Math.sin(b.latitude * rad) -
    Math.sin(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.cos(dLon);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

export type Snapped = {
  segment: number;
  point: Coordinates;
  along: number;
  /** Metres between the position and the route. */
  offset: number;
};

function closestOnSegments(
  route: NavRoute,
  position: Coordinates,
  first: number,
  last: number,
): Snapped {
  // Flat approximation around the position; segments are short.
  const sx = 111_320 * Math.cos((position.latitude * Math.PI) / 180);
  const sy = 110_540;
  let best: Snapped = { segment: first, point: route.points[first], along: 0, offset: Infinity };
  for (let i = first; i <= last; i++) {
    const a = route.points[i];
    const b = route.points[i + 1];
    const ax = (a.longitude - position.longitude) * sx;
    const ay = (a.latitude - position.latitude) * sy;
    const dx = (b.longitude - a.longitude) * sx;
    const dy = (b.latitude - a.latitude) * sy;
    const length = dx * dx + dy * dy;
    const t = length === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length));
    const offset = Math.hypot(ax + t * dx, ay + t * dy);
    if (offset < best.offset) {
      best = {
        segment: i,
        offset,
        along: route.along[i] + t * (route.along[i + 1] - route.along[i]),
        point: {
          latitude: a.latitude + t * (b.latitude - a.latitude),
          longitude: a.longitude + t * (b.longitude - a.longitude),
        },
      };
    }
  }
  return best;
}

/**
 * The nearest place on the route, searched around the previous segment first so a
 * route that passes the same spot twice does not jump ahead.
 */
export function snapToRoute(route: NavRoute, position: Coordinates, fromSegment = 0): Snapped {
  const lastSegment = route.points.length - 2;
  const near = closestOnSegments(
    route,
    position,
    Math.max(0, Math.min(fromSegment - 3, lastSegment)),
    Math.min(lastSegment, fromSegment + 60),
  );
  if (near.offset < 40) return near;
  const anywhere = closestOnSegments(route, position, 0, lastSegment);
  return anywhere.offset < near.offset - 20 ? anywhere : near;
}

export function pointAt(route: NavRoute, along: number): Coordinates {
  const { points } = route;
  if (along <= 0) return points[0];
  let low = 0;
  let high = points.length - 1;
  if (along >= route.along[high]) return points[high];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (route.along[middle] <= along) low = middle;
    else high = middle;
  }
  const t = (along - route.along[low]) / (route.along[high] - route.along[low] || 1);
  return {
    latitude: points[low].latitude + t * (points[high].latitude - points[low].latitude),
    longitude: points[low].longitude + t * (points[high].longitude - points[low].longitude),
  };
}

/** The part of the route between two distances. */
export function sliceRoute(route: NavRoute, from: number, to: number): Coordinates[] {
  return [
    pointAt(route, from),
    ...route.points.filter((_, i) => route.along[i] > from && route.along[i] < to),
    pointAt(route, to),
  ];
}

/** Direction of the road just ahead, which is steadier than the GPS heading. */
export function headingAhead(route: NavRoute, along: number, look = 25): number {
  const end = route.along[route.along.length - 1];
  const from = Math.max(0, Math.min(along, end - look));
  return bearingBetween(pointAt(route, from), pointAt(route, from + look));
}

export type Progress = {
  snapped: Snapped;
  /** Index of the maneuver ahead. */
  next: number;
  toNext: number;
  remainingMetres: number;
  remainingSeconds: number;
};

/** A maneuver counts as passed this far beyond its point. */
const PASSED_METRES = 10;

export function progressAt(route: NavRoute, snapped: Snapped): Progress {
  const { steps } = route;
  const startOf = (i: number) => route.along[steps[i].beginIndex];
  let next = 1;
  while (next < steps.length - 1 && startOf(next) < snapped.along - PASSED_METRES) next++;
  const current = steps[next - 1];
  const toNext = Math.max(0, startOf(next) - snapped.along);
  const share = current.metres > 0 ? Math.min(1, toNext / current.metres) : 0;
  return {
    snapped,
    next,
    toNext,
    remainingMetres: Math.max(0, route.metres - snapped.along),
    remainingSeconds:
      current.seconds * share + steps.slice(next).reduce((sum, s) => sum + s.seconds, 0),
  };
}

/** Whether a fix is clearly away from the route, allowing for GPS inaccuracy. */
export function isOffRoute(offset: number, accuracy: number | null, mode: TravelMode): boolean {
  const base = mode === 'auto' ? 40 : 25;
  return offset > Math.max(base, Math.min(accuracy ?? 0, 60) * 1.5);
}

/** How far ahead of a maneuver each announcement is made. */
function thresholds(mode: TravelMode, speed: number) {
  if (mode === 'pedestrian') return { far: 80, near: null, now: 15 };
  if (mode === 'bicycle') return { far: 200, near: null, now: 30 };
  const now = Math.max(35, Math.min(80, speed * 4));
  return speed > 22 ? { far: 1000, near: 350, now } : { far: 400, near: 150, now };
}

/**
 * The sentence due at this point of the route, if any. `said` remembers what has
 * been announced and is updated. `withDistance` prefixes "In 300 metres".
 */
export function dueAnnouncement(
  route: NavRoute,
  progress: Progress,
  mode: TravelMode,
  speed: number,
  said: Set<string>,
  withDistance: (metres: number, sentence: string) => string,
): string | null {
  const { next, toNext } = progress;
  const step = route.steps[next];
  const limits = thresholds(mode, speed);
  const once = (stage: string) => {
    const key = `${next}:${stage}`;
    if (said.has(key)) return false;
    said.add(key);
    return true;
  };

  if (toNext <= limits.now) {
    once('far');
    once('near');
    return once('now') ? step.spoken : null;
  }
  if (limits.near !== null && toNext <= limits.near) {
    once('far');
    return once('near') ? withDistance(toNext, step.alert) : null;
  }
  // Skipped when a closer announcement would follow straight after it.
  if (toNext <= limits.far) {
    return toNext > (limits.near ?? limits.now) * 1.6 && once('far')
      ? withDistance(toNext, step.alert)
      : null;
  }
  const previous = route.steps[next - 1];
  const travelled = progress.snapped.along - route.along[previous.beginIndex];
  if (next > 1 && previous.after && travelled > 20 && toNext > limits.far * 1.5 && once('after')) {
    return previous.after;
  }
  return null;
}
