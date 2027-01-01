/**
 * Style-spec layer definitions, shared verbatim by MapLibre GL JS and MapLibre Native.
 * Everything is drawn from GeoJSON sources on the GPU, never one React view per location.
 */
import type {
  CircleLayerSpecification,
  ExpressionSpecification,
  LineLayerSpecification,
} from 'maplibre-gl';

export const SOURCE = {
  selected: 'selected',
  user: 'user',
  measure: 'measure',
} as const;

export const measureLayers: (LineLayerSpecification | CircleLayerSpecification)[] = [
  {
    id: 'measure-line',
    type: 'line',
    source: SOURCE.measure,
    paint: { 'line-color': '#111111', 'line-width': 3, 'line-dasharray': [2, 1.5] },
  },
  {
    id: 'measure-points',
    type: 'circle',
    source: SOURCE.measure,
    filter: ['==', ['geometry-type'], 'Point'],
    paint: {
      'circle-radius': 6,
      'circle-color': '#ffffff',
      'circle-stroke-width': 3,
      'circle-stroke-color': '#111111',
    },
  },
];

export const INITIAL_VIEW = { center: [4.6, 51.9] as [number, number], zoom: 6 };

// The marker radius of the server style by zoom (`markers-circle`), with a floor so a
// selected place stays visible from far away.
const MARKER_RADIUS: [zoom: number, radius: number][] = [
  [13, 3.2],
  [14, 6],
  [15, 7.4],
  [16, 14.8],
  [17, 19.5],
  [18, 36],
  [19, 54],
  [20, 83],
  [21, 108],
  [22, 129],
];
const SMALLEST_MARKER = 9;

const aroundMarker = (gap: number, scale: number) =>
  [
    'interpolate',
    ['exponential', 0.5],
    ['zoom'],
    ...MARKER_RADIUS.flatMap(([zoom, radius]) => [
      zoom,
      Math.max(SMALLEST_MARKER, radius * scale) + gap,
    ]),
  ] as unknown as number;

const STATUS_COLOR: ExpressionSpecification = ['coalesce', ['get', 'color'], '#d6bf8c'];

/** How far each ring starts outside the marker. */
const RINGS = [
  // A soft glow and a band in the place's own status colour, round a white rim.
  { id: 'selected-glow', gap: 8.5, width: 10, color: STATUS_COLOR, opacity: 0.4 },
  { id: 'selected-ring', gap: 5, width: 4.5, color: STATUS_COLOR, opacity: 1 },
  { id: 'selected-halo', gap: 2, width: 3, color: '#ffffff', opacity: 1 },
];

/** The selection ring, sized along with the markers. */
export const selectedLayersFor = (scale: number): CircleLayerSpecification[] =>
  RINGS.map((ring) => ({
    id: ring.id,
    type: 'circle',
    source: SOURCE.selected,
    paint: {
      'circle-radius': aroundMarker(ring.gap, scale),
      'circle-color': 'rgba(0,0,0,0)',
      'circle-stroke-width': ring.width,
      'circle-stroke-color': ring.color,
      'circle-stroke-opacity': ring.opacity,
      // Flat on the ground in the tilted view, like the marker it surrounds.
      'circle-pitch-alignment': 'map',
    },
  }));

export const userLayers: CircleLayerSpecification[] = [
  {
    id: 'user-halo',
    type: 'circle',
    source: SOURCE.user,
    paint: { 'circle-radius': 18, 'circle-color': '#1668e3', 'circle-opacity': 0.22 },
  },
  {
    id: 'user-dot',
    type: 'circle',
    source: SOURCE.user,
    paint: {
      'circle-radius': 7,
      'circle-color': '#1668e3',
      'circle-stroke-width': 3,
      'circle-stroke-color': '#ffffff',
    },
  },
];
