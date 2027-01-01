/**
 * Geometry of a photo edit. Points on the photo are in its upright source pixels.
 * "Output" coordinates are relative to the centre of the turned picture: flipped,
 * then rotated in quarter turns, then straightened.
 */
export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
export type Orientation = { flip: boolean; turns: 0 | 1 | 2 | 3 };
export type Turned = Orientation & { angle: number };
/** The kept rectangle: its centre (from the picture's centre) and size, in output coordinates. */
export type Crop = { x: number; y: number; width: number; height: number };
export type Handle = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const radians = (degrees: number) => (degrees * Math.PI) / 180;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const frameSize = ({ width, height }: Size, turns: number): Size =>
  turns % 2 ? { width: height, height: width } : { width, height };

export const fullCrop = ({ width, height }: Size): Crop => ({ x: 0, y: 0, width, height });

/** Where a point of the photo appears, relative to the picture's centre. */
export function toOutput(point: Point, source: Size, { flip, turns, angle }: Turned): Point {
  let x = point.x - source.width / 2;
  let y = point.y - source.height / 2;
  if (flip) x = -x;
  for (let i = 0; i < turns; i++) [x, y] = [-y, x];
  const c = Math.cos(radians(angle));
  const s = Math.sin(radians(angle));
  return { x: x * c - y * s, y: x * s + y * c };
}

export function fromOutput(point: Point, source: Size, { flip, turns, angle }: Turned): Point {
  const c = Math.cos(radians(angle));
  const s = Math.sin(radians(angle));
  let x = point.x * c + point.y * s;
  let y = -point.x * s + point.y * c;
  for (let i = 0; i < turns; i++) [x, y] = [y, -x];
  if (flip) x = -x;
  return { x: x + source.width / 2, y: y + source.height / 2 };
}

/** Half the extent of a straight rectangle along the axes of a picture turned by `angle`. */
function reach(width: number, height: number, angle: number): Point {
  const c = Math.abs(Math.cos(radians(angle)));
  const s = Math.abs(Math.sin(radians(angle)));
  return { x: (width * c + height * s) / 2, y: (width * s + height * c) / 2 };
}

/** The crop's centre along the unstraightened picture's axes. */
function alongFrame({ x, y }: Point, angle: number): Point {
  const c = Math.cos(radians(angle));
  const s = Math.sin(radians(angle));
  return { x: x * c + y * s, y: -x * s + y * c };
}

/** Whether every corner of the crop lies on the straightened picture. */
export function fits(crop: Crop, frame: Size, angle: number, slack = 0.5): boolean {
  const centre = alongFrame(crop, angle);
  const r = reach(crop.width, crop.height, angle);
  return (
    Math.abs(centre.x) + r.x <= frame.width / 2 + slack &&
    Math.abs(centre.y) + r.y <= frame.height / 2 + slack
  );
}

/** Shrinks (keeping its shape) and moves a crop until it has no empty corners. */
export function fitCrop(crop: Crop, frame: Size, angle: number): Crop {
  const r = reach(crop.width, crop.height, angle);
  const k = Math.min(1, frame.width / 2 / r.x, frame.height / 2 / r.y);
  const limit = {
    x: Math.max(0, frame.width / 2 - r.x * k),
    y: Math.max(0, frame.height / 2 - r.y * k),
  };
  const centre = alongFrame(crop, angle);
  const u = clamp(centre.x, -limit.x, limit.x);
  const v = clamp(centre.y, -limit.y, limit.y);
  const c = Math.cos(radians(angle));
  const s = Math.sin(radians(angle));
  return { x: u * c - v * s, y: u * s + v * c, width: crop.width * k, height: crop.height * k };
}

const between = (a: Crop, b: Crop, t: number): Crop => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  width: a.width + (b.width - a.width) * t,
  height: a.height + (b.height - a.height) * t,
});

/** The furthest step from `from` (which fits) towards `to` that still fits. */
export function limitCrop(from: Crop, to: Crop, frame: Size, angle: number): Crop {
  if (fits(to, frame, angle)) return to;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 24; i++) {
    const middle = (low + high) / 2;
    if (fits(between(from, to, middle), frame, angle)) low = middle;
    else high = middle;
  }
  return between(from, to, low);
}

const fromEdges = (left: number, top: number, right: number, bottom: number): Crop => ({
  x: (left + right) / 2,
  y: (top + bottom) / 2,
  width: right - left,
  height: bottom - top,
});

/**
 * The crop after dragging one of its handles by (dx, dy). With a `ratio` (width over
 * height) the shape is kept; the opposite edge or corner stays where it was.
 */
export function dragCrop(
  start: Crop,
  handle: Handle,
  dx: number,
  dy: number,
  { frame, angle, ratio, min }: { frame: Size; angle: number; ratio: number | null; min: number },
): Crop {
  if (handle === 'move') {
    return fitCrop({ ...start, x: start.x + dx, y: start.y + dy }, frame, angle);
  }
  const left = start.x - start.width / 2;
  const right = start.x + start.width / 2;
  const top = start.y - start.height / 2;
  const bottom = start.y + start.height / 2;
  const west = handle.includes('w');
  const east = handle.includes('e');
  const north = handle.includes('n');
  const south = handle.includes('s');

  if (ratio === null) {
    // One direction at a time, so a corner can slide along the edge of the picture.
    const wide = limitCrop(
      start,
      fromEdges(
        west ? Math.min(left + dx, right - min) : left,
        top,
        east ? Math.max(right + dx, left + min) : right,
        bottom,
      ),
      frame,
      angle,
    );
    return limitCrop(
      wide,
      fromEdges(
        wide.x - wide.width / 2,
        north ? Math.min(top + dy, bottom - min) : top,
        wide.x + wide.width / 2,
        south ? Math.max(bottom + dy, top + min) : bottom,
      ),
      frame,
      angle,
    );
  }

  const across = start.width + (east ? dx : -dx);
  const down = start.height + (south ? dy : -dy);
  const wanted =
    (east || west) && (north || south)
      ? Math.max(across, down * ratio)
      : east || west
        ? across
        : down * ratio;
  const width = Math.max(wanted, min, min * ratio);
  const height = width / ratio;
  return limitCrop(
    start,
    {
      x: west ? right - width / 2 : east ? left + width / 2 : start.x,
      y: north ? bottom - height / 2 : south ? top + height / 2 : start.y,
      width,
      height,
    },
    frame,
    angle,
  );
}

/** The largest crop of a shape, around `centre`. */
export function ratioCrop(frame: Size, ratio: number, centre: Point = { x: 0, y: 0 }): Crop {
  const width = Math.min(frame.width, frame.height * ratio);
  return { x: centre.x, y: centre.y, width, height: width / ratio };
}

/** The chosen crop (or the whole picture) fitted onto the straightened picture. */
export const effectiveCropFor = (crop: Crop | null, frame: Size, angle: number): Crop =>
  fitCrop(crop ?? fullCrop(frame), frame, angle);

/** The crop of a picture turned a quarter clockwise (1) or anticlockwise (-1). */
export const rotateCrop = ({ x, y, width, height }: Crop, direction: 1 | -1): Crop =>
  direction === 1
    ? { x: -y, y: x, width: height, height: width }
    : { x: y, y: -x, width: height, height: width };

export const flipCrop = (crop: Crop, axis: 'horizontal' | 'vertical'): Crop =>
  axis === 'horizontal' ? { ...crop, x: -crop.x } : { ...crop, y: -crop.y };

/** The size of the exported picture: never larger than the crop or the given limits. */
export function limitSize(
  { width, height }: Size,
  limits: { longEdge?: number | null; maxLongEdge?: number; maxWidth?: number },
): Size {
  const long = Math.max(width, height);
  const scale = Math.min(
    1,
    (limits.longEdge ?? Infinity) / long,
    (limits.maxLongEdge ?? Infinity) / long,
    (limits.maxWidth ?? Infinity) / width,
  );
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
