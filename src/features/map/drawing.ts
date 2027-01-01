/** A line drawn for a new place, shown as a band of its real width, or an area. */
import type {
  CircleLayerSpecification,
  FillLayerSpecification,
  LineLayerSpecification,
} from 'maplibre-gl';
import type { Feature, FeatureCollection } from 'geojson';

import { distanceMetres } from '@/domain/geo';
import type { Coordinates } from '@/domain/location';

/** As the server stores it, a `widthMetres` of 0 is an area rather than a line. */
export type Drawing = { points: readonly Coordinates[]; widthMetres: number; color: string };

export const DRAWING_SOURCE = 'drawing';

export function lineLength(points: readonly Coordinates[]): number {
  return points.reduce((sum, p, i) => sum + (i ? distanceMetres(points[i - 1], p) : 0), 0);
}

/** Halfway along the line, used as the position of the drawn place. */
export function lineMiddle(points: readonly Coordinates[]): Coordinates | null {
  let left = lineLength(points) / 2;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const length = distanceMetres(a, b);
    if (length > 0 && left <= length) {
      const part = left / length;
      return {
        latitude: a.latitude + (b.latitude - a.latitude) * part,
        longitude: a.longitude + (b.longitude - a.longitude) * part,
      };
    }
    left -= length;
  }
  return points[0] ?? null;
}

const EARTH_CIRCUMFERENCE_M = 40_075_016.686;

/** Size and centre of the area within the corners, on a plane touching their latitude. */
function measureArea(points: readonly Coordinates[]) {
  const origin = points[0] ?? { latitude: 0, longitude: 0 };
  const latitude = points.reduce((sum, p) => sum + p.latitude, 0) / (points.length || 1);
  const north = EARTH_CIRCUMFERENCE_M / 360;
  const east = north * Math.cos((latitude * Math.PI) / 180);
  const flat = points.map((p) => [
    (p.longitude - origin.longitude) * east,
    (p.latitude - origin.latitude) * north,
  ]);
  let twice = 0;
  let x = 0;
  let y = 0;
  flat.forEach(([ax, ay], i) => {
    const [bx, by] = flat[(i + 1) % flat.length];
    const cross = ax * by - bx * ay;
    twice += cross;
    x += (ax + bx) * cross;
    y += (ay + by) * cross;
  });
  return {
    size: Math.abs(twice) / 2,
    centre:
      Math.abs(twice) < 1
        ? null
        : {
            latitude: origin.latitude + y / (3 * twice) / north,
            longitude: origin.longitude + x / (3 * twice) / east,
          },
  };
}

/** In square metres. */
export const areaSize = (points: readonly Coordinates[]) => measureArea(points).size;

/** Used as the position of the drawn place; corners on one line have no area to centre on. */
export const areaCentre = (points: readonly Coordinates[]) =>
  measureArea(points).centre ?? lineMiddle(points);

export function drawingData(drawing: Drawing | null): FeatureCollection {
  const positions = (drawing?.points ?? []).map((p) => [p.longitude, p.latitude]);
  const shape: Feature[] = [];
  if (drawing?.widthMetres === 0 && positions.length > 2) {
    shape.push({
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [[...positions, positions[0]]] },
      properties: {},
    });
  } else if (positions.length > 1) {
    shape.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: positions },
      properties: {},
    });
  }
  return {
    type: 'FeatureCollection',
    features: [
      ...shape,
      ...positions.map((coordinates, i) => ({
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates },
        properties: { last: i === positions.length - 1 },
      })),
    ],
  };
}

const TILE_PX = 512;

/** A width in metres as a line width in pixels, exact at every zoom level. */
function metresWide(metres: number, latitude: number) {
  const across = EARTH_CIRCUMFERENCE_M * Math.cos((latitude * Math.PI) / 180);
  const pixels = (zoom: number) => (metres * TILE_PX * 2 ** zoom) / across;
  return ['interpolate', ['exponential', 2], ['zoom'], 0, pixels(0), 24, pixels(24)] as const;
}

const metresPerPixel = (latitude: number, zoom: number) =>
  (EARTH_CIRCUMFERENCE_M * Math.cos((latitude * Math.PI) / 180)) / (TILE_PX * 2 ** zoom);

/**
 * A marker on the map: the pin of a single place, or one for changing a drawing (a
 * point, a new point between two, or all of it).
 */
export type DrawingHandle = {
  key: string;
  kind: 'pin' | 'point' | 'middle' | 'move';
  /** The point, or the one before a new point. */
  index: number;
  coordinates: Coordinates;
  selected?: boolean;
  /** Shown, but not to be dragged. */
  fixed?: boolean;
};

export type HandlePhase = 'press' | 'start' | 'drag' | 'end';

/** How the markers look: `touch` is the area that can be grabbed, `size` what is seen. */
export const HANDLE_LOOKS = {
  /** A round head on a stem, whose lower end is the position. */
  pin: { touch: 44, size: 36, height: 54, fill: '#2f6b57', border: '#ffffff', glyph: '' },
  point: { touch: 36, size: 20, fill: '#ffffff', border: '#2f6b57', glyph: '' },
  selected: { touch: 36, size: 24, fill: '#2f6b57', border: '#ffffff', glyph: '' },
  middle: { touch: 30, size: 18, fill: '#ffffffd9', border: '#2f6b57', glyph: '+' },
  move: { touch: 44, size: 34, fill: '#2f6b57', border: '#ffffff', glyph: '✥' },
} as const;

export const pinHandle = (coordinates: Coordinates, fixed = false): DrawingHandle => ({
  // A native marker is redrawn only when it is replaced, hence the keys.
  key: fixed ? 'pin-fixed' : 'pin',
  kind: 'pin',
  index: 0,
  coordinates,
  fixed,
});

/**
 * Whether a press at `x, y` on screen landed on the pin standing on `tip`. Measured on
 * screen, as the pin stays upright when the map is turned or tilted.
 */
export function isOnPin([x, y]: readonly number[], [tipX, tipY]: readonly number[]): boolean {
  const { touch, height } = HANDLE_LOOKS.pin;
  return Math.abs(x - tipX) <= touch / 2 && y <= tipY && y >= tipY - height;
}

/** Shorter pieces than this on screen have no room for a marker in between. */
const MIDDLE_ROOM_PX = 56;
const MOVE_ABOVE_PX = 44;

export function drawingHandles(
  { points, widthMetres }: Drawing,
  zoom: number,
  selected: number | null,
): DrawingHandle[] {
  if (points.length === 0) return [];
  const pixel = metresPerPixel(points[0].latitude, zoom);
  const closed = widthMetres === 0 && points.length > 2;
  const handles: DrawingHandle[] = [];
  points.forEach((point, index) => {
    const next = closed ? points[(index + 1) % points.length] : points[index + 1];
    if (next && distanceMetres(point, next) > MIDDLE_ROOM_PX * pixel) {
      const coordinates = {
        latitude: (point.latitude + next.latitude) / 2,
        longitude: (point.longitude + next.longitude) / 2,
      };
      handles.push({ key: `middle-${index}`, kind: 'middle', index, coordinates });
    }
    const on = selected === index;
    // A native marker is redrawn only when it is replaced, hence the key.
    const key = `point-${index}${on ? '-selected' : ''}`;
    handles.push({ key, kind: 'point', index, coordinates: point, selected: on });
  });
  if (points.length > 1) {
    const longitudes = points.map((p) => p.longitude);
    const top = Math.max(...points.map((p) => p.latitude));
    const above = (MOVE_ABOVE_PX * pixel) / (EARTH_CIRCUMFERENCE_M / 360);
    const coordinates = {
      latitude: top + above,
      longitude: (Math.min(...longitudes) + Math.max(...longitudes)) / 2,
    };
    handles.push({ key: 'move', kind: 'move', index: 0, coordinates });
  }
  return handles;
}

/**
 * Whether a press landed on one of the markers. Phones pass such a press on to the
 * map as well, where it must not add a point.
 */
export function isOnHandle(drawing: Drawing, zoom: number, at: Coordinates): boolean {
  const pixel = metresPerPixel(at.latitude, zoom);
  return drawingHandles(drawing, zoom, null).some(
    (handle) =>
      distanceMetres(handle.coordinates, at) < (HANDLE_LOOKS[handle.kind].touch / 2) * pixel,
  );
}

export type Drag = { handle: DrawingHandle; base: readonly Coordinates[]; from: Coordinates };

export function startDrag(
  points: readonly Coordinates[],
  handle: DrawingHandle,
  from: Coordinates,
): Drag {
  // Dragging between two points first adds the point that is then dragged.
  const base =
    handle.kind === 'middle'
      ? [...points.slice(0, handle.index + 1), from, ...points.slice(handle.index + 1)]
      : points;
  return { handle, base, from };
}

/** The drawing with its dragged marker at `to`. */
export function draggedPoints({ handle, base, from }: Drag, to: Coordinates): Coordinates[] {
  if (handle.kind === 'move') {
    return base.map((p) => ({
      latitude: p.latitude + to.latitude - from.latitude,
      longitude: p.longitude + to.longitude - from.longitude,
    }));
  }
  const moved = handle.kind === 'middle' ? handle.index + 1 : handle.index;
  return base.map((p, index) => (index === moved ? to : p));
}

export function drawingLayers(
  drawing: Drawing | null,
): (FillLayerSpecification | LineLayerSpecification | CircleLayerSpecification)[] {
  // The latitude changes the scale, which matters only across many kilometres.
  const band = metresWide(
    drawing?.widthMetres ?? 0,
    drawing?.points[0]?.latitude ?? 52,
  ) as unknown as number;
  const isLine: LineLayerSpecification['filter'] = ['==', ['geometry-type'], 'LineString'];
  const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
  const notPoint: LineLayerSpecification['filter'] = ['!=', ['geometry-type'], 'Point'];
  return [
    {
      id: 'drawing-area',
      type: 'fill',
      source: DRAWING_SOURCE,
      filter: ['==', ['geometry-type'], 'Polygon'],
      paint: { 'fill-color': drawing?.color ?? '#000000', 'fill-opacity': 0.5 },
    },
    {
      id: 'drawing-band',
      type: 'line',
      source: DRAWING_SOURCE,
      filter: isLine,
      layout: round,
      paint: {
        'line-color': drawing?.color ?? '#000000',
        'line-opacity': 0.6,
        'line-width': band,
      },
    },
    {
      id: 'drawing-edge',
      type: 'line',
      source: DRAWING_SOURCE,
      filter: notPoint,
      layout: round,
      paint: { 'line-color': '#ffffff', 'line-width': 1.5, 'line-gap-width': band },
    },
    {
      id: 'drawing-centre',
      type: 'line',
      source: DRAWING_SOURCE,
      filter: notPoint,
      paint: { 'line-color': '#ffb000', 'line-width': 2.5, 'line-dasharray': [2, 1.5] },
    },
    {
      id: 'drawing-points',
      type: 'circle',
      source: DRAWING_SOURCE,
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-radius': ['case', ['get', 'last'], 8, 5.5],
        'circle-color': '#ffffff',
        'circle-stroke-width': 3,
        'circle-stroke-color': '#2f6b57',
        'circle-pitch-alignment': 'map',
      },
    },
  ];
}
