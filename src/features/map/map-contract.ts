import type { StyleSpecification } from 'maplibre-gl';
import type { ReactElement } from 'react';

import type { Coordinates } from '@/domain/location';

import type { AerialImagery } from './aerial';
import type { Drawing, DrawingHandle, HandlePhase } from './drawing';
import type { PickView } from './pick-area';
import type { Relief } from './relief';

export type MapStatus = 'loading' | 'ready' | 'error';

export type Padding = { top: number; right: number; bottom: number; left: number };

export const NO_PADDING: Padding = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * `key` changes whenever the camera should move, even to the same place.
 * No `zoom` keeps the current one; `zoomBy` changes it relative to now. `padding`
 * keeps the target clear of overlays.
 */
export type CameraRequest = {
  coordinates?: Coordinates;
  zoom?: number;
  zoomBy?: number;
  padding?: Padding;
  /** Leans the view to this angle; 0 looks straight down. */
  pitch?: number;
  /** Which compass direction is up. */
  bearing?: number;
  /** A steady move of this length, for following a position. */
  duration?: number;
  key: number;
};

/** Extra lines and shapes of a screen, drawn beneath the places. */
export type MapOverlay = {
  id: string;
  data: object;
  layers: Record<string, unknown>[];
};

export type PhotoBubble = { id: number; coordinates: Coordinates; url: string };

/** The server's own tile layers: scales to hundreds of thousands of places. */
export type MapContent = {
  headers: Record<string, string>;
  /** Requests starting with this receive the headers. */
  authPrefix: string;
  sources: Record<string, Record<string, unknown>>;
  layers: Record<string, unknown>[];
  filter: unknown[] | null;
  photos: PhotoBubble[];
  textureBase: string;
};

export type InViewFeature = {
  id: number;
  title: string;
  status: number;
  coordinates: Coordinates;
};

export type MapView = { center: Coordinates; zoom: number; features: InViewFeature[] };

export type LocationMapProps = {
  mapStyle: string | StyleSpecification;
  content: MapContent;
  /** Aerial photos over the basemap, beneath its labels and the places. */
  aerial: AerialImagery | null;
  /** Size of the selection ring, following the marker size setting. */
  markerScale: number;
  /** Shaded heights over the basemap and photos. */
  relief: Relief | null;
  selected: Coordinates | null;
  /** The status colour of the selected place, for the ring round it. */
  selectedColor?: string;
  userPosition: Coordinates | null;
  measure: readonly Coordinates[];
  /** The line being drawn for a new place. */
  drawing: Drawing | null;
  /** Markers for changing it. */
  handles: readonly DrawingHandle[];
  onHandle: (phase: HandlePhase, handle: DrawingHandle, at: Coordinates) => void;
  camera: CameraRequest | null;
  /** `feature` is what was pressed, when known, so it can be shown before it has loaded. */
  onSelect: (id: string | null, feature?: InViewFeature) => void;
  /** Several server places were under one press. */
  onChoose: (features: InViewFeature[]) => void;
  /** When set, presses add measuring points instead of selecting places. */
  onMeasurePoint?: (coordinates: Coordinates) => void;
  /** Left out by screens that list nothing, which saves looking. */
  onViewChange?: (view: MapView) => void;
  /** The user moved or zoomed the map by hand. */
  onPan?: () => void;
  overlays?: readonly MapOverlay[];
  /** Set while a new place is being put on the map. */
  pick?: {
    /** What lies over the map; `null` until it has been laid out. */
    covered: Padding | null;
    /** The place whose position on screen is wanted. */
    pin: Coordinates | null;
    /** Shows a pin that stays at the pick point while the map moves. */
    floating: boolean;
    /** Called when the map comes to rest, and when what covers it or the pin changes. */
    onView: (view: PickView) => void;
  };
  onStatusChange: (status: MapStatus) => void;
};

export type LocationMapComponent = (props: LocationMapProps) => ReactElement;
