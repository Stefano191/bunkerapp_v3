import { colorMatrix, IDENTITY } from '@/features/photos/editor/color';
import { neutralizeOrientation } from '@/features/photos/editor/exif';
import {
  dragCrop,
  fits,
  fromOutput,
  frameSize,
  toOutput,
  type Crop,
  type Point,
} from '@/features/photos/editor/geometry';
import {
  chooseRatio,
  commit,
  effectiveCrop,
  flipState,
  INITIAL_STATE,
  isUntouched,
  outputSize,
  redo,
  resizeOptions,
  startHistory,
  turnState,
  undo,
  type EditState,
} from '@/features/photos/editor/state';
import { follow, keepWithin, measure, rest } from '@/features/photos/zoom';

const photo = { width: 4000, height: 3000 };

/** The source points under the corners of the kept area. */
function corners(state: EditState): Point[] {
  const { x, y, width, height } = effectiveCrop(state, photo);
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]
    .map(([i, j]) => fromOutput({ x: x + (i * width) / 2, y: y + (j * height) / 2 }, photo, state))
    .map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
}

const sorted = (points: Point[]) =>
  points.map(({ x, y }) => `${x},${y}`).sort();

test('straightening shrinks the crop until no empty corner shows', () => {
  const state = { ...INITIAL_STATE, angle: 10 };
  const crop = effectiveCrop(state, photo);

  expect(crop.width).toBeLessThan(photo.width);
  expect(crop.width / crop.height).toBeCloseTo(4 / 3);
  for (const corner of corners(state)) {
    expect(corner.x).toBeGreaterThanOrEqual(0);
    expect(corner.x).toBeLessThanOrEqual(photo.width);
    expect(corner.y).toBeGreaterThanOrEqual(0);
    expect(corner.y).toBeLessThanOrEqual(photo.height);
  }
});

test('every turn, mirror and angle maps points back to where they came from', () => {
  const point = { x: 123, y: 2456 };
  for (const turns of [0, 1, 2, 3] as const) {
    for (const flip of [false, true]) {
      const turned = { turns, flip, angle: 7.5 };
      const back = fromOutput(toOutput(point, photo, turned), photo, turned);
      expect(back.x).toBeCloseTo(point.x);
      expect(back.y).toBeCloseTo(point.y);
    }
  }
});

test('turning and mirroring keep the same part of the photo', () => {
  const chosen: EditState = {
    ...chooseRatio(INITIAL_STATE, photo, '1:1'),
    crop: { x: 500, y: -200, width: 1000, height: 1000 },
    angle: 5,
  };
  const kept = sorted(corners(chosen));

  for (const next of [
    turnState(chosen, 1),
    turnState(chosen, -1),
    flipState(chosen, 'horizontal'),
    flipState(chosen, 'vertical'),
    flipState(turnState(chosen, 1), 'horizontal'),
  ]) {
    expect(sorted(corners(next))).toEqual(kept);
  }
  // Mirroring shows what was on the left on the right.
  const mirrored = flipState(chosen, 'horizontal');
  expect(mirrored.crop!.x).toBe(-500);
  expect(toOutput({ x: 0, y: 1500 }, photo, { ...mirrored, angle: 0 }).x).toBeGreaterThan(0);
  // A 4:3 crop of a turned picture is a 3:4 one.
  expect(turnState(chooseRatio(INITIAL_STATE, photo, '4:3'), 1).ratio).toBe('3:4');
});

test('dragging a crop handle keeps the shape and stays on the picture', () => {
  const frame = frameSize(photo, 0);
  const start: Crop = { x: 0, y: 0, width: 2000, height: 2000 };
  const settings = { frame, angle: 12, ratio: 1, min: 100 };

  const grown = dragCrop(start, 'se', 5000, 5000, settings);
  expect(grown.width).toBeCloseTo(grown.height);
  expect(grown.width).toBeGreaterThan(start.width);
  expect(fits(grown, frame, 12)).toBe(true);
  // The opposite corner stayed put.
  expect(grown.x - grown.width / 2).toBeCloseTo(-1000);
  expect(grown.y - grown.height / 2).toBeCloseTo(-1000);

  const free = dragCrop(start, 'w', -5000, 0, { ...settings, ratio: null });
  expect(fits(free, frame, 12)).toBe(true);
  expect(free.height).toBeCloseTo(2000);

  const moved = dragCrop(start, 'move', 5000, 0, settings);
  expect(fits(moved, frame, 12)).toBe(true);
  expect(moved.width).toBeCloseTo(2000);
});

test('the result respects the upload limits and the chosen size', () => {
  expect(outputSize(INITIAL_STATE, photo, {})).toEqual({ width: 4000, height: 3000 });
  expect(outputSize(INITIAL_STATE, photo, { maxWidth: 1500 })).toEqual({
    width: 1500,
    height: 1125,
  });
  expect(outputSize(turnState(INITIAL_STATE, 1), photo, { maxWidth: 1500 })).toEqual({
    width: 1500,
    height: 2000,
  });
  expect(outputSize({ ...INITIAL_STATE, longEdge: 1024 }, photo)).toEqual({
    width: 1024,
    height: 768,
  });
  expect(resizeOptions({ width: 1500, height: 1125 })).toEqual([null, 1280, 1024, 800, 640]);

  expect(isUntouched(INITIAL_STATE, photo)).toBe(true);
  expect(isUntouched(turnState(turnState(INITIAL_STATE, 1), -1), photo)).toBe(true);
  expect(isUntouched({ ...INITIAL_STATE, longEdge: 1024 }, photo)).toBe(false);
  expect(isUntouched(flipState(INITIAL_STATE, 'vertical'), photo)).toBe(false);
});

test('undo and redo walk through the edits', () => {
  const turned = turnState(INITIAL_STATE, 1);
  const filtered: EditState = { ...turned, filter: 'sepia' };
  let history = commit(commit(startHistory(INITIAL_STATE), turned), filtered);
  // Repeating the current state adds nothing.
  expect(commit(history, filtered)).toBe(history);

  history = undo(undo(history));
  expect(history.present).toEqual(INITIAL_STATE);
  expect(undo(history)).toBe(history);
  history = redo(history);
  expect(history.present).toEqual(turned);
  // A new edit drops what was undone.
  expect(commit(history, { ...turned, angle: 3 }).future).toEqual([]);
});

test('only changed colours need a matrix, and black and white has equal channels', () => {
  expect(colorMatrix(INITIAL_STATE)).toBeNull();
  expect(colorMatrix({ ...INITIAL_STATE, filter: 'mono', strength: 0 })).toBeNull();
  expect(colorMatrix({ ...INITIAL_STATE, filter: 'mono' })).not.toEqual(IDENTITY);

  const mono = colorMatrix({ ...INITIAL_STATE, filter: 'mono' })!;
  const apply = (rgb: number[], row: number) =>
    mono[row * 5] * rgb[0] + mono[row * 5 + 1] * rgb[1] + mono[row * 5 + 2] * rgb[2] + mono[row * 5 + 4];
  expect(apply([0.9, 0.2, 0.1], 0)).toBeCloseTo(apply([0.9, 0.2, 0.1], 1));
  expect(apply([0.9, 0.2, 0.1], 1)).toBeCloseTo(apply([0.9, 0.2, 0.1], 2));
});

/** A JPEG start with an EXIF block holding only the orientation. */
function jpeg(orientation: number, little: boolean): Uint8Array {
  const short = (v: number) => (little ? [v & 255, v >> 8] : [v >> 8, v & 255]);
  const long = (v: number) =>
    little ? [...short(v & 0xffff), ...short(v >>> 16)] : [...short(v >>> 16), ...short(v & 0xffff)];
  const tiff = [
    ...(little ? [0x49, 0x49] : [0x4d, 0x4d]),
    ...short(42),
    ...long(8),
    ...short(1),
    ...short(0x0112),
    ...short(3),
    ...long(1),
    ...short(orientation),
    0,
    0,
    ...long(0),
  ];
  const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const length = exif.length + 2;
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, length >> 8, length & 255, ...exif, 0xff, 0xda]);
}

test('the EXIF orientation is read and reset in a copy', () => {
  for (const little of [true, false]) {
    const original = jpeg(6, little);
    const result = neutralizeOrientation(original);
    expect(result.orientation).toBe(6);
    expect(neutralizeOrientation(result.bytes).orientation).toBe(1);
    // The original is left alone.
    expect(neutralizeOrientation(original).orientation).toBe(6);
  }
  const plain = new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 0]);
  expect(neutralizeOrientation(plain)).toEqual({ bytes: plain, orientation: 1 });
});

test('pinching keeps the photo under the fingers, also when one is lifted', () => {
  const middle = { x: 200, y: 400 };
  const start = [
    { id: 0, x: 150, y: 400 },
    { id: 1, x: 250, y: 400 },
  ];
  const grip = { ...measure(start, middle), from: { scale: 1, x: 0, y: 0 } };

  // Twice as far apart around a point 40 to the right of the middle.
  const spread = [
    { id: 0, x: 140, y: 400 },
    { id: 1, x: 340, y: 400 },
  ];
  const zoomed = follow(grip, spread, middle, 1, 5);
  expect(zoomed).toEqual({ scale: 2, x: 40, y: 0 });

  // A new grip with the finger that stayed: nothing moves until it does.
  const one = [spread[1]];
  const after = { ...measure(one, middle), from: zoomed };
  expect(follow(after, one, middle, 1, 5)).toEqual(zoomed);
  expect(follow(after, [{ id: 1, x: 330, y: 420 }], middle, 1, 5)).toEqual({
    scale: 2,
    x: 30,
    y: 20,
  });
});

test('a released photo comes to rest within the zoom range and the view', () => {
  const bound = (scale: number) => ({ x: (scale - 1) * 200, y: 0 });

  // Zoomed out too far: back to the whole photo, in the middle.
  expect(rest({ scale: 0.8, x: 30, y: 10 }, { x: 0, y: 0 }, 5, bound)).toEqual({
    scale: 1,
    x: 0,
    y: 0,
  });
  // Too far in: shrinks around the fingers.
  expect(rest({ scale: 10, x: 0, y: 0 }, { x: 100, y: 0 }, 5, bound)).toEqual({
    scale: 5,
    x: 50,
    y: 0,
  });
  // Dragging on keeps a photo that lies further out where it is, not beyond.
  expect(keepWithin(310, 300, 200)).toBe(300);
  expect(keepWithin(250, 300, 200)).toBe(250);
  expect(keepWithin(-260, 0, 200)).toBe(-200);
});
