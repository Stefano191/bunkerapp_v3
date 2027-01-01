/**
 * Pinching and dragging, computed from where the fingers are. Positions are
 * relative to the middle of the view; a photo at `x`, `y` and `scale` shows its
 * point q (from its centre) at (x + scale·q.x, y + scale·q.y).
 * Take a new grip whenever a finger joins or leaves, so nothing jumps.
 */
export type Transform = { scale: number; x: number; y: number };
export type Point = { x: number; y: number };
export type Finger = { id: number; x: number; y: number };
/** Where the fingers were and how far apart, and the photo at that moment. */
export type Grip = { centre: Point; spread: number; from: Transform };

const clamp = (value: number, min: number, max: number) => {
  'worklet';
  return Math.min(max, Math.max(min, value));
};

/** The middle of the fingers and their average distance from it. */
export function measure(fingers: readonly Finger[], middle: Point) {
  'worklet';
  let x = 0;
  let y = 0;
  for (const finger of fingers) {
    x += finger.x / fingers.length;
    y += finger.y / fingers.length;
  }
  let spread = 0;
  for (const finger of fingers) spread += Math.hypot(finger.x - x, finger.y - y) / fingers.length;
  return { centre: { x: x - middle.x, y: y - middle.y }, spread };
}

/** The photo after the fingers moved, with what was under them still under them. */
export function follow(
  grip: Grip,
  fingers: readonly Finger[],
  middle: Point,
  min: number,
  max: number,
): Transform {
  'worklet';
  const { centre, spread } = measure(fingers, middle);
  // One finger drags; two or more also stretch.
  const stretch = grip.spread > 1 && spread > 1 ? spread / grip.spread : 1;
  const scale = clamp(grip.from.scale * stretch, min, max);
  const ratio = scale / grip.from.scale;
  return {
    scale,
    x: centre.x - (grip.centre.x - grip.from.x) * ratio,
    y: centre.y - (grip.centre.y - grip.from.y) * ratio,
  };
}

/**
 * Keeps a drag within `bound` of the middle, without pulling back a photo that
 * already lies further out (that happens when the fingers are lifted).
 */
export function keepWithin(next: number, from: number, bound: number) {
  'worklet';
  return clamp(next, Math.min(-bound, from), Math.max(bound, from));
}

/** Where a photo comes to rest: within the zoom range and covering the view. */
export function rest(
  current: Transform,
  focus: Point,
  max: number,
  bound: (scale: number) => Point,
): Transform {
  'worklet';
  const scale = clamp(current.scale, 1, max);
  const ratio = scale / current.scale;
  const limit = bound(scale);
  return {
    scale,
    x: clamp(focus.x - (focus.x - current.x) * ratio, -limit.x, limit.x),
    y: clamp(focus.y - (focus.y - current.y) * ratio, -limit.y, limit.y),
  };
}
