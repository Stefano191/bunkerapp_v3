/**
 * Free roaming: exploring without a destination. Which place to head for, how the user
 * is travelling and what the trip adds up to, as plain functions.
 */
import { distanceMetres } from '@/domain/geo';
import type { Coordinates } from '@/domain/location';
import { bearingBetween, type TravelMode } from '@/domain/navigation';
import type { Fix } from '@/features/navigation/fix';

export type RoamMode = 'walk' | 'bike' | 'car';
/** `detect` follows the speed. */
export type ModeChoice = RoamMode | 'detect';

export const TRAVEL_MODE: Record<RoamMode, TravelMode> = {
  walk: 'pedestrian',
  bike: 'bicycle',
  car: 'auto',
};

// Mode detection. Speeds are metres per second.

const STANDING = 0.5;
const BIKE_FROM = 2.8;
const CAR_FROM = 7;
/** Speeding up is believed quickly; slowing down may just be traffic. */
const FASTER_AFTER_MS = 5000;
const SLOWER_AFTER_MS = 45_000;
const RANK: Record<RoamMode, number> = { walk: 0, bike: 1, car: 2 };

export function speedMode(speed: number): RoamMode | null {
  if (speed > CAR_FROM) return 'car';
  if (speed > BIKE_FROM) return 'bike';
  return speed > STANDING ? 'walk' : null;
}

export type Detector = { mode: RoamMode; candidate: RoamMode | null; since: number };

export function detectMode(detector: Detector, speed: number, now: number): Detector {
  const seen = speedMode(speed);
  if (seen === null || seen === detector.mode) {
    return detector.candidate === null ? detector : { ...detector, candidate: null };
  }
  const faster = RANK[seen] > RANK[detector.mode];
  const continued =
    detector.candidate !== null && RANK[detector.candidate] > RANK[detector.mode] === faster;
  const since = continued ? detector.since : now;
  if (continued && now - since >= (faster ? FASTER_AFTER_MS : SLOWER_AFTER_MS)) {
    return { mode: seen, candidate: null, since: now };
  }
  return { mode: detector.mode, candidate: seen, since };
}

// Movement.

export type Motion = {
  position: Coordinates;
  at: number;
  speed: number;
  /** Direction of travel, once known. */
  course: number | null;
  /** Where speed and course were last measured from. */
  anchor: Coordinates;
  anchorAt: number;
};

/** Without movement for this long, the speed is taken to be zero. */
export const STILL_MS = 5000;

/** Browsers often report no speed or direction, so both are also measured from movement. */
export function motionFrom(previous: Motion | null, fix: Fix, now: number): Motion {
  const position = { latitude: fix.latitude, longitude: fix.longitude };
  if (!previous) {
    return {
      position,
      at: now,
      speed: fix.speed,
      course: fix.course,
      anchor: position,
      anchorAt: now,
    };
  }
  const moved = distanceMetres(previous.anchor, position);
  // Jitter within the accuracy of the fix is not movement.
  const threshold = Math.max(3, Math.min(fix.accuracy ?? 0, 30) * 0.5);
  let { anchor, anchorAt, course, speed } = previous;
  if (moved >= threshold) {
    speed = moved / Math.max(0.5, (now - anchorAt) / 1000);
    course = bearingBetween(anchor, position);
    anchor = position;
    anchorAt = now;
  } else if (now - anchorAt > STILL_MS) {
    speed = 0;
  }
  if (fix.speed > 0.3) speed = fix.speed;
  return { position, at: now, speed, course: fix.course ?? course, anchor, anchorAt };
}

/** The shortest turn from one bearing to another, -180–180. */
export const turnBetween = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180;

/** Moving, the direction of travel counts; standing, the compass does. */
export function nextHeading(
  current: number,
  motion: Pick<Motion, 'speed' | 'course'>,
  compass: number | null,
): number {
  const aim =
    motion.speed > 1.2 && motion.course !== null
      ? motion.course
      : (compass ?? motion.course ?? current);
  const turn = turnBetween(current, aim);
  // Small wobbles would keep the map and arrows trembling.
  if (Math.abs(turn) < 3) return current;
  return (current + turn * 0.75 + 360) % 360;
}

export type Direction = 'ahead' | 'right' | 'behind' | 'left';

export function directionOf(relative: number): Direction {
  if (Math.abs(relative) <= 45) return 'ahead';
  if (Math.abs(relative) >= 135) return 'behind';
  return relative > 0 ? 'right' : 'left';
}

// Choosing the place to head for.

export type Place = { id: string; coordinates: Coordinates };
export type Ranked<T> = { place: T; metres: number };

export type Tracker = {
  current: string | null;
  /** Followed however far away it is. */
  pinned: string | null;
  /** Newest last, so that "previous" can bring them back. */
  skipped: readonly string[];
  reached: readonly string[];
  /** Where the last place was reached. */
  reachedAt: Coordinates | null;
};

export const NO_TRACKER: Tracker = {
  current: null,
  pinned: null,
  skipped: [],
  reached: [],
  reachedAt: null,
};

/** Places still to visit, nearest first. */
export function rank<T extends Place>(
  places: readonly T[],
  position: Coordinates,
  tracker: Tracker,
): Ranked<T>[] {
  const done = new Set([...tracker.skipped, ...tracker.reached]);
  return places
    .filter((place) => !done.has(place.id))
    .map((place) => ({ place, metres: distanceMetres(position, place.coordinates) }))
    .sort((a, b) => a.metres - b.metres);
}

export function chooseTarget<T extends Place>(
  tracker: Tracker,
  ranked: readonly Ranked<T>[],
): string | null {
  if (tracker.pinned !== null) return tracker.pinned;
  const nearest = ranked[0];
  if (!nearest) return null;
  const held = ranked.find((r) => r.place.id === tracker.current);
  // Two places about as far away would otherwise keep swapping.
  if (held && held.metres - nearest.metres < Math.max(15, held.metres * 0.15)) {
    return held.place.id;
  }
  return nearest.place.id;
}

export function skip(tracker: Tracker, id: string): Tracker {
  return {
    ...tracker,
    current: null,
    pinned: null,
    skipped: [...tracker.skipped.filter((other) => other !== id), id],
  };
}

/** Brings back the place skipped last and keeps to it. */
export function previous(tracker: Tracker): Tracker {
  const id = tracker.skipped.at(-1);
  if (id === undefined) return tracker;
  return { ...tracker, current: id, pinned: id, skipped: tracker.skipped.slice(0, -1) };
}

export function pin(tracker: Tracker, id: string): Tracker {
  return {
    ...tracker,
    current: id,
    pinned: id,
    skipped: tracker.skipped.filter((other) => other !== id),
    reached: tracker.reached.filter((other) => other !== id),
  };
}

export const unpin = (tracker: Tracker): Tracker => ({ ...tracker, current: null, pinned: null });

export const restore = (tracker: Tracker, id: string): Tracker => ({
  ...tracker,
  skipped: tracker.skipped.filter((other) => other !== id),
});

const REACH: Record<RoamMode, number> = { walk: 20, bike: 30, car: 50 };
/** After reaching one place, this much movement before the next one counts. */
const REACH_GAP = 25;

export const reachRadius = (mode: RoamMode, accuracy: number | null) =>
  Math.max(REACH[mode], Math.min(accuracy ?? 0, 40));

export function hasReached(
  tracker: Tracker,
  position: Coordinates,
  metres: number,
  mode: RoamMode,
  accuracy: number | null,
): boolean {
  if (metres > reachRadius(mode, accuracy)) return false;
  // Places often stand together; standing still must not tick them all off.
  return (
    tracker.pinned !== null ||
    !tracker.reachedAt ||
    distanceMetres(tracker.reachedAt, position) >= REACH_GAP
  );
}

export function reach(tracker: Tracker, id: string, position: Coordinates): Tracker {
  return {
    ...tracker,
    current: null,
    pinned: null,
    reached: [...tracker.reached, id],
    reachedAt: position,
  };
}

/** Faster than this is driving past rather than visiting (m/s, about 29 km/h). */
const VISIT_SPEED = 8;
const VISIT_ACCURACY = 40;

/** Whether being at a place counts as a visit on the account, which cannot be undone. */
export const countsAsVisit = (speed: number, accuracy: number | null) =>
  speed <= VISIT_SPEED && (accuracy ?? 0) <= VISIT_ACCURACY;

/** How close a new target must be to be announced. */
export const ANNOUNCE_METRES: Record<RoamMode, number> = { walk: 300, bike: 600, car: 1500 };

// The trip.

export type Trip = {
  startedAt: number;
  metres: number;
  /** Time spent covering those metres. */
  movingMs: number;
  trail: readonly Coordinates[];
  trailAt: number;
};

const TRAIL_POINTS = 1500;
/** Faster than this between two fixes is a jump of the signal, not travel. */
const IMPOSSIBLE_SPEED = 90;

export const startTrip = (now: number): Trip => ({
  startedAt: now,
  metres: 0,
  movingMs: 0,
  trail: [],
  trailAt: now,
});

export function addToTrip(
  trip: Trip,
  position: Coordinates,
  accuracy: number | null,
  now: number,
): Trip {
  // Rough positions would add distance that was never travelled.
  if ((accuracy ?? 0) > 60) return trip;
  const last = trip.trail.at(-1);
  if (!last) return { ...trip, trail: [position], trailAt: now };
  const step = distanceMetres(last, position);
  if (step < Math.max(5, Math.min(accuracy ?? 0, 30) * 0.5)) return trip;
  const elapsed = now - trip.trailAt;
  const jumped = step / Math.max(1, elapsed / 1000) > IMPOSSIBLE_SPEED;
  // Time stood still before setting off again does not count.
  const moving = Math.min(elapsed, (step / STANDING) * 1000);
  let trail = [...trip.trail, position];
  if (trail.length > TRAIL_POINTS) {
    trail = trail.filter((_, i) => i % 2 === 0 || i === trail.length - 1);
  }
  return {
    ...trip,
    metres: trip.metres + (jumped ? 0 : step),
    movingMs: trip.movingMs + (jumped ? 0 : moving),
    trail,
    trailAt: now,
  };
}

/** Average speed while moving, metres per second. */
export const averageSpeed = (trip: Trip) =>
  trip.movingMs > 0 ? trip.metres / (trip.movingMs / 1000) : 0;

// Camera and radar.

export function cameraView(mode: RoamMode, speed: number, headingUp: boolean) {
  const car = speed > 22 ? 14.8 : speed > 14 ? 15.5 : 16.2;
  const zoom = mode === 'walk' ? 17.4 : mode === 'bike' ? 16.6 : car;
  const pitch = !headingUp ? 0 : mode === 'walk' ? 30 : mode === 'bike' ? 45 : 55;
  return { zoom, pitch };
}

/** The middle and zoom that show two positions in a view of this size (512 px tiles). */
export function fitView(a: Coordinates, b: Coordinates, width: number, height: number) {
  const center = {
    latitude: (a.latitude + b.latitude) / 2,
    longitude: (a.longitude + b.longitude) / 2,
  };
  const size = Math.max(100, Math.min(width, height) * 0.7);
  const metres = Math.max(40, distanceMetres(a, b));
  const perPixelAtZero = 78_271.5 * Math.cos((center.latitude * Math.PI) / 180);
  const zoom = Math.log2((perPixelAtZero * size) / metres);
  return { center, zoom: Math.max(5, Math.min(18, zoom)) };
}

const RADAR_RANGES = [100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000];

/** The smallest round range that holds the eight nearest. */
export function radarRange(sortedMetres: readonly number[]): number {
  const want = sortedMetres[Math.min(7, sortedMetres.length - 1)] ?? 0;
  return RADAR_RANGES.find((range) => range >= want) ?? RADAR_RANGES.at(-1)!;
}

/** Where a place shows on the radar, as shares of the radius from the middle, y down. */
export function radarPoint(bearing: number, up: number, metres: number, range: number) {
  const angle = ((bearing - up) * Math.PI) / 180;
  const share = Math.min(1, metres / range);
  return { x: Math.sin(angle) * share, y: -Math.cos(angle) * share };
}
