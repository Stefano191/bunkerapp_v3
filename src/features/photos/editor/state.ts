import {
  effectiveCropFor,
  flipCrop,
  frameSize,
  limitSize,
  ratioCrop,
  rotateCrop,
  type Crop,
  type Orientation,
  type Point,
  type Size,
} from './geometry';

export const RATIOS = [
  'free',
  'original',
  '1:1',
  '4:3',
  '3:4',
  '3:2',
  '2:3',
  '16:9',
  '9:16',
] as const;
export type RatioId = (typeof RATIOS)[number];

export const ADJUSTMENTS = [
  'brightness',
  'contrast',
  'saturation',
  'warmth',
  'vignette',
] as const;
export type AdjustmentKey = (typeof ADJUSTMENTS)[number];

export const FILTER_IDS = [
  'none',
  'vivid',
  'warm',
  'cool',
  'matte',
  'mono',
  'noir',
  'sepia',
  'vintage',
] as const;
export type FilterId = (typeof FILTER_IDS)[number];

/** Drawn on the photo, in its own pixels, so it turns and flips with it. */
export type Mark =
  | { kind: 'pen' | 'blur' | 'pixelate'; color: string; width: number; points: number[] }
  | { kind: 'arrow'; color: string; width: number; from: Point; to: Point }
  | {
      kind: 'ellipse' | 'rect';
      color: string;
      width: number;
      centre: Point;
      rx: number;
      ry: number;
      /** Degrees; keeps a shape upright as it looked when drawn. */
      tilt: number;
    };
export type MarkKind = Mark['kind'];

export type EditState = Orientation & {
  /** Straightening, in degrees clockwise. */
  angle: number;
  /** Null keeps the whole picture. */
  crop: Crop | null;
  ratio: RatioId;
  adjust: Record<AdjustmentKey, number>;
  filter: FilterId;
  /** How strongly the filter applies, 0 to 1. */
  strength: number;
  marks: Mark[];
  /** Longest side of the result; null keeps it as large as allowed. */
  longEdge: number | null;
};

export const INITIAL_STATE: EditState = {
  flip: false,
  turns: 0,
  angle: 0,
  crop: null,
  ratio: 'free',
  adjust: { brightness: 0, contrast: 0, saturation: 0, warmth: 0, vignette: 0 },
  filter: 'none',
  strength: 1,
  marks: [],
  longEdge: null,
};

export const STRAIGHTEN_LIMIT = 45;
export const RESIZE_STEPS = [2048, 1600, 1280, 1024, 800, 640];

export function ratioValue(ratio: RatioId, frame: Size): number | null {
  if (ratio === 'free') return null;
  if (ratio === 'original') return frame.width / frame.height;
  const [width, height] = ratio.split(':').map(Number);
  return width / height;
}

const swapped: Partial<Record<RatioId, RatioId>> = {
  '4:3': '3:4',
  '3:4': '4:3',
  '3:2': '2:3',
  '2:3': '3:2',
  '16:9': '9:16',
  '9:16': '16:9',
};

/** What is kept, after fitting the chosen crop onto the straightened picture. */
export const effectiveCrop = (state: EditState, source: Size): Crop =>
  effectiveCropFor(state.crop, frameSize(source, state.turns), state.angle);

export function turnState(state: EditState, direction: 1 | -1): EditState {
  return {
    ...state,
    turns: ((state.turns + (direction === 1 ? 1 : 3)) % 4) as Orientation['turns'],
    crop: state.crop && rotateCrop(state.crop, direction),
    ratio: swapped[state.ratio] ?? state.ratio,
  };
}

export function flipState(state: EditState, axis: 'horizontal' | 'vertical'): EditState {
  // Mirroring what is on screen turns the other way round.
  const turns = axis === 'horizontal' ? 4 - state.turns : 6 - state.turns;
  return {
    ...state,
    flip: !state.flip,
    turns: (turns % 4) as Orientation['turns'],
    angle: state.angle === 0 ? 0 : -state.angle,
    crop: state.crop && flipCrop(state.crop, axis),
  };
}

export function chooseRatio(state: EditState, source: Size, ratio: RatioId): EditState {
  const frame = frameSize(source, state.turns);
  const value = ratioValue(ratio, frame);
  if (value === null) return { ...state, ratio };
  const { x, y } = effectiveCrop(state, source);
  return { ...state, ratio, crop: ratioCrop(frame, value, { x, y }) };
}

export function outputSize(
  state: EditState,
  source: Size,
  limits: { maxLongEdge?: number; maxWidth?: number } = {},
): Size {
  return limitSize(effectiveCrop(state, source), { ...limits, longEdge: state.longEdge });
}

/** The smaller sizes worth offering for a result that would otherwise be `full`. */
export function resizeOptions(full: Size): (number | null)[] {
  const long = Math.max(full.width, full.height);
  return [null, ...RESIZE_STEPS.filter((step) => step < long * 0.95)].slice(0, 5);
}

/** True when exporting would only reproduce the original. */
export function isUntouched(state: EditState, source: Size): boolean {
  const crop = effectiveCrop(state, source);
  return (
    !state.flip &&
    state.turns === 0 &&
    state.angle === 0 &&
    crop.width >= source.width - 0.5 &&
    crop.height >= source.height - 0.5 &&
    Object.values(state.adjust).every((value) => value === 0) &&
    (state.filter === 'none' || state.strength === 0) &&
    state.marks.length === 0 &&
    (state.longEdge === null || state.longEdge >= Math.max(source.width, source.height))
  );
}

// --- History -----------------------------------------------------------------

const HISTORY_LIMIT = 100;

export type History = { past: EditState[]; present: EditState; future: EditState[] };

export const startHistory = (present: EditState): History => ({
  past: [],
  present,
  future: [],
});

export const sameState = (a: EditState, b: EditState) => JSON.stringify(a) === JSON.stringify(b);

export function commit(history: History, next: EditState): History {
  if (sameState(history.present, next)) return history;
  return {
    past: [...history.past, history.present].slice(-HISTORY_LIMIT),
    present: next,
    future: [],
  };
}

export function undo(history: History): History {
  const previous = history.past.at(-1);
  if (!previous) return history;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redo(history: History): History {
  const [next, ...future] = history.future;
  if (!next) return history;
  return { past: [...history.past, history.present], present: next, future };
}
