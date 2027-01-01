/**
 * Shaded relief from laser height measurements: PDOK's AHN at half a metre in the
 * Netherlands, and the coarser Mapterhorn terrain elsewhere.
 */
import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';

import { TILT_DEGREES } from './buildings';

export type ReliefChoice = 'off' | 'ground' | 'surface';
export type ReliefStrength = 'soft' | 'normal' | 'strong';

export type Relief = {
  /** Bare ground, or including buildings and trees. */
  model: 'dtm' | 'dsm';
  exaggeration: number;
  /** A plain background under the shading, so only the shapes show. */
  only: boolean;
};

const STRENGTH: Record<ReliefStrength, number> = { soft: 0.35, normal: 0.6, strong: 0.95 };

export function toRelief(
  choice: ReliefChoice,
  strength: ReliefStrength,
  only: boolean,
): Relief | null {
  if (choice === 'off') return null;
  return { model: choice === 'ground' ? 'dtm' : 'dsm', exaggeration: STRENGTH[strength], only };
}

export const TERRAIN_TILES = 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp';
export const TERRAIN_MAX_ZOOM = 14;
/** Map zoom from which the half metre heights are used. */
export const LIDAR_FROM_ZOOM = 14;
/** A 256 px tile at this level is about as fine as the half metre measurements. */
export const LIDAR_MAX_ZOOM = 17;
export const RELIEF_ATTRIBUTION =
  '<a href="https://www.ahn.nl">AHN</a> <a href="https://mapterhorn.com/attribution">© Mapterhorn</a>';
export const RELIEF_BACKGROUND = '#8d8f89';

export const hillshadePaint = (relief: Relief, direction: number) => ({
  'hillshade-illumination-direction': direction,
  'hillshade-illumination-anchor': 'map' as const,
  'hillshade-exaggeration': relief.exaggeration,
  'hillshade-shadow-color': '#05070a',
  'hillshade-highlight-color': '#ffffff',
  'hillshade-accent-color': '#1b2a38',
});

/** How the map is looked at right now; not remembered between visits. */
export type ReliefView = { direction: number; playing: boolean; tilted: boolean };

const INITIAL: ReliefView = { direction: 315, playing: false, tilted: false };
// Phones redraw less often, which is plenty for a slowly moving light.
const FRAME = Platform.OS === 'web' ? { ms: 40, degrees: 2.4 } : { ms: 100, degrees: 6 };

let state = INITIAL;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

function update(change: Partial<ReliefView>) {
  state = { ...state, ...change };
  if (state.playing && !timer) {
    timer = setInterval(
      () => update({ direction: (state.direction + FRAME.degrees) % 360 }),
      FRAME.ms,
    );
  } else if (!state.playing && timer) {
    clearInterval(timer);
    timer = null;
  }
  listeners.forEach((listener) => listener());
}

export const reliefView = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  update,
  /** Moves the light an eighth of a turn. */
  turn: () => update({ direction: (Math.round(state.direction / 45) * 45 + 45) % 360 }),
  /** Stops the light; the 3D view works without relief, so it stays. */
  reset: () => update({ ...INITIAL, tilted: state.tilted }),
};

// The animation must not keep running, and using battery, in the background.
AppState?.addEventListener('change', (next) => {
  if (next !== 'active' && state.playing) update({ playing: false });
});

export const useReliefView = () =>
  useSyncExternalStore(reliefView.subscribe, reliefView.get, reliefView.get);

const isTilted = () => state.tilted;
/** Only follows the 3D switch, not the moving light. */
export const useTilted = () => useSyncExternalStore(reliefView.subscribe, isTilted, isTilted);

/** The angle a camera move should end at; `undefined` leaves it as it is. */
export const cameraPitch = () => (state.tilted ? TILT_DEGREES : undefined);
