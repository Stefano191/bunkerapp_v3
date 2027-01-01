import {
  addToTrip,
  averageSpeed,
  cameraView,
  chooseTarget,
  countsAsVisit,
  detectMode,
  directionOf,
  fitView,
  hasReached,
  motionFrom,
  nextHeading,
  NO_TRACKER,
  pin,
  previous,
  radarPoint,
  radarRange,
  rank,
  reach,
  skip,
  startTrip,
  unpin,
  type Detector,
  type Motion,
} from '@/features/roam/roam';

/** 0.001° of latitude is about 111 m. */
const north = (steps: number) => ({ latitude: 52 + steps * 0.001, longitude: 5 });
const place = (id: string, steps: number) => ({ id, coordinates: north(steps) });
const places = [place('far', 3), place('near', 1), place('middle', 2)];
const here = north(0);

const target = (tracker = NO_TRACKER, position = here) =>
  chooseTarget(tracker, rank(places, position, tracker));

test('the nearest place is headed for, and skipping and going back walk through them', () => {
  expect(target()).toBe('near');
  const once = skip(NO_TRACKER, 'near');
  expect(target(once)).toBe('middle');
  const twice = skip(once, 'middle');
  expect(target(twice)).toBe('far');

  const back = previous(twice);
  expect(back.pinned).toBe('middle');
  expect(target(back)).toBe('middle');
  expect(previous(previous(back)).pinned).toBe('near');
  expect(previous(NO_TRACKER)).toBe(NO_TRACKER);
});

test('a pinned place is kept however far away, until it is let go', () => {
  const pinned = pin(skip(NO_TRACKER, 'far'), 'far');
  expect(pinned.skipped).toEqual([]);
  expect(target(pinned)).toBe('far');
  expect(target(unpin(pinned))).toBe('near');
});

test('places about as far away do not keep swapping', () => {
  const pair = [place('a', 1), place('b', 1.05)];
  const held = { ...NO_TRACKER, current: 'b' };
  expect(chooseTarget(held, rank(pair, here, held))).toBe('b');
  // Clearly nearer does take over.
  const apart = [place('a', 1), place('b', 1.5)];
  expect(chooseTarget(held, rank(apart, here, held))).toBe('a');
});

test('reaching a place moves on, without ticking off its neighbours while standing', () => {
  expect(hasReached(NO_TRACKER, north(0.9), 11, 'walk', 5)).toBe(true);
  expect(hasReached(NO_TRACKER, north(0.5), 55, 'walk', 5)).toBe(false);
  // A car does not get as close.
  expect(hasReached(NO_TRACKER, north(0.6), 45, 'car', 5)).toBe(true);

  const done = reach(NO_TRACKER, 'near', north(1));
  expect(target(done, north(1))).toBe('middle');
  expect(hasReached(done, north(1.1), 10, 'walk', 5)).toBe(false);
  expect(hasReached(done, north(1.3), 10, 'walk', 5)).toBe(true);
  // One chosen on purpose counts at once.
  expect(hasReached(pin(done, 'middle'), north(1), 10, 'walk', 5)).toBe(true);
});

test('driving past or a poor position is not a visit', () => {
  expect(countsAsVisit(1.4, 10)).toBe(true);
  expect(countsAsVisit(14, 10)).toBe(false);
  expect(countsAsVisit(0, 120)).toBe(false);
});

test('the way of travelling follows the speed, slowly when slowing down', () => {
  const at = (detector: Detector, speed: number, from: number, to: number) => {
    let state = detector;
    for (let second = from; second <= to; second++) {
      state = detectMode(state, speed, second * 1000);
    }
    return state;
  };
  const walking: Detector = { mode: 'walk', candidate: null, since: 0 };
  expect(at(walking, 15, 1, 4).mode).toBe('walk');
  const driving = at(walking, 15, 1, 7);
  expect(driving.mode).toBe('car');
  expect(at(walking, 5, 1, 7).mode).toBe('bike');
  // A queue, or a red light, does not get you out of the car.
  expect(at(driving, 1.4, 10, 40).mode).toBe('car');
  expect(at(driving, 0, 10, 200).mode).toBe('car');
  expect(at(driving, 1.4, 10, 60).mode).toBe('walk');
});

test('speed and direction are measured when the device gives none', () => {
  const fix = (steps: number) => ({ ...north(steps), accuracy: 5, speed: 0, course: null });
  let motion: Motion = motionFrom(null, fix(0), 0);
  motion = motionFrom(motion, fix(0.5), 10_000);
  expect(motion.speed).toBeCloseTo(5.56, 1);
  expect(motion.course).toBeCloseTo(0);
  // Jitter is not movement, and standing still ends up at zero.
  motion = motionFrom(motion, fix(0.5001), 12_000);
  expect(motion.speed).toBeGreaterThan(5);
  motion = motionFrom(motion, fix(0.5), 20_000);
  expect(motion.speed).toBe(0);
  expect(motion.course).toBeCloseTo(0);
});

test('the heading turns the short way, by movement or else by compass', () => {
  expect(nextHeading(350, { speed: 3, course: 10 }, 180)).toBeCloseTo(5);
  expect(nextHeading(0, { speed: 0, course: 90 }, 270)).toBeCloseTo(292.5);
  expect(nextHeading(100, { speed: 0, course: null }, 101)).toBe(100);
  expect(directionOf(-170)).toBe('behind');
  expect(directionOf(60)).toBe('right');
});

test('the trip counts real movement only', () => {
  let trip = startTrip(0);
  trip = addToTrip(trip, north(0), 5, 0);
  trip = addToTrip(trip, north(0.01), 5, 1000);
  expect(trip.metres).toBe(0);
  for (let i = 1; i <= 10; i++) {
    trip = addToTrip(trip, north(i * 0.1), 5, i * 1000);
  }
  expect(trip.metres).toBeCloseTo(111, 0);
  expect(averageSpeed(trip)).toBeCloseTo(11.1, 0);
  // A rough fix and a jump of the signal add nothing.
  trip = addToTrip(trip, north(5), 500, 11_000);
  trip = addToTrip(trip, north(50), 5, 12_000);
  expect(trip.metres).toBeCloseTo(111, 0);
  expect(trip.trail.at(-1)).toEqual(north(50));
  // A long stop before moving on does not drag the average down.
  trip = addToTrip(trip, north(50.1), 5, 600_000);
  expect(trip.movingMs).toBeLessThan(40_000);
});

test('the camera leans only when the map turns, and the overview shows both ends', () => {
  expect(cameraView('car', 5, true).pitch).toBeGreaterThan(cameraView('walk', 1, true).pitch);
  expect(cameraView('car', 5, false).pitch).toBe(0);
  expect(cameraView('car', 30, true).zoom).toBeLessThan(cameraView('car', 5, true).zoom);
  const near = fitView(here, north(1), 400, 600);
  const far = fitView(here, north(20), 400, 600);
  expect(near.center.latitude).toBeCloseTo(52.0005, 5);
  expect(near.zoom).toBeGreaterThan(far.zoom);
});

test('the radar holds the nearest places and turns with you', () => {
  expect(radarRange([])).toBe(100);
  expect(radarRange([30, 40, 450])).toBe(500);
  expect(radarRange([1, 2, 3, 4, 5, 6, 7, 150, 9000])).toBe(200);
  const east = radarPoint(90, 90, 50, 100);
  expect(east.x).toBeCloseTo(0);
  expect(east.y).toBeCloseTo(-0.5);
  // Beyond the range it stays on the rim.
  expect(radarPoint(90, 0, 900, 100).x).toBeCloseTo(1);
});
