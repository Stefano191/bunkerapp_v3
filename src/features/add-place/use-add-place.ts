import { useEffect, useMemo, useRef, useState } from 'react';

import { createLocation } from '@/data/remote/contributions';
import { distanceMetres, formatArea, formatDistance } from '@/domain/geo';
import type { Coordinates } from '@/domain/location';
import {
  checkDraft,
  MAX_GPS_ACCURACY_METRES,
  type Draft,
} from '@/features/contributions/new-location-form';
import {
  areaCentre,
  areaSize,
  draggedPoints,
  drawingHandles,
  isOnHandle,
  lineLength,
  lineMiddle,
  pinHandle,
  startDrag,
  type Drag,
  type Drawing,
  type DrawingHandle,
  type HandlePhase,
} from '@/features/map/drawing';
import { NO_PADDING, type Padding } from '@/features/map/map-contract';
import { cameraPadding, isPinVisible, type PickView } from '@/features/map/pick-area';
import { reliefView } from '@/features/map/relief';
import { locateOnce, type PositionResult } from '@/services/position';
import { useExplore } from '@/state/explore';
import { useSession } from '@/state/session';

import { newLocationSchema } from '../../../bunkerapp_package/interfaces/new_location/new_location_interface';
import { PolygonUtils } from '../../../bunkerapp_package/utils/PolygonUtils';

export const FORM_STEPS = ['details', 'war', 'type', 'review'] as const;
export type FormStep = (typeof FORM_STEPS)[number];
export type AddStage = 'pick' | FormStep | 'done';

/** Points are only accepted from this zoom, as in the old app. */
export const PRECISE_ZOOM = 16;
const DUPLICATE_METRES = 50;

const EMPTY: Draft = {
  latitude: '',
  longitude: '',
  name: '',
  description: '',
  war: null,
  builder: null,
  type: null,
};

/** In metres. A width of 0 would make it an area. */
export const LINE_WIDTHS = { min: 1, max: 50 } as const;
export const LINE_KINDS = ['road', 'water'] as const;
export type LineKind = (typeof LINE_KINDS)[number];
const NO_HANDLES: DrawingHandle[] = [];

type State = {
  stage: AddStage;
  /** Whether the place is a single pin, a drawn line or an area. */
  mode: 'point' | 'line' | 'area';
  /** Where the single pin was put. */
  pin: Coordinates | null;
  points: Coordinates[];
  /** Earlier versions of the points, for undo. */
  history: Coordinates[][];
  /** The point picked to be removed. */
  selected: number | null;
  drag: Drag | null;
  lineWidth: number;
  lineKind: LineKind;
  position: Coordinates | null;
  draft: Draft;
  gps: { coordinates: Coordinates; accuracyMetres: number | null } | null;
  locating: boolean;
  problem: string | null;
  discarding: boolean;
  sending: boolean;
  failure: string | null;
  createdId: number | null;
};

const INITIAL: State = {
  stage: 'pick',
  mode: 'point',
  pin: null,
  points: [],
  history: [],
  selected: null,
  drag: null,
  lineWidth: 10,
  lineKind: 'road',
  position: null,
  draft: EMPTY,
  gps: null,
  locating: false,
  problem: null,
  discarding: false,
  sending: false,
  failure: null,
  createdId: null,
};

const initialState = (adding: { at?: Coordinates; pin?: boolean } | null): State =>
  adding?.pin && adding.at ? { ...INITIAL, pin: adding.at } : INITIAL;

/** Changes the points, keeping what was there to undo to. */
const edit = (s: State, points: Coordinates[], selected: number | null = null): State => ({
  ...s,
  points,
  history: [...s.history, s.points],
  selected,
  discarding: false,
});

const positionProblem = (result: Exclude<PositionResult, { status: 'ok' }>) =>
  result.status === 'denied'
    ? 'app.newLocation.permissionOff'
    : result.reason === 'services-off'
      ? 'app.newLocation.servicesOff'
      : 'app.newLocation.noPosition';

/** A hair under the limit still counts, as the map rounds its own zoom. */
const closeEnough = (zoom: number) => zoom >= PRECISE_ZOOM - 0.01;

const sees = ({ pinAt, size, covered }: PickView) =>
  pinAt !== null && isPinVisible(pinAt, size, covered);

const sameCover = (a: PickView, b: PickView) =>
  JSON.stringify([a.size, a.covered]) === JSON.stringify([b.size, b.covered]);

/** The flow of adding a place: put a pin on the map, describe it, send it. */
export function useAddPlace() {
  const { api } = useSession();
  const { adding, startAdding, stopAdding, focus, view, userPosition } = useExplore();
  const [state, setState] = useState(() => initialState(adding));
  /** What the map last saw at the pick point. */
  const [pickView, setPickView] = useState<PickView | null>(null);
  const [session, setSession] = useState(adding);
  if (adding !== session) {
    setSession(adding);
    setState(initialState(adding));
    setPickView(null);
  }

  const update = (values: Partial<State>) => setState((s) => ({ ...s, ...values }));
  const restore3d = useRef(false);

  useEffect(() => {
    if (!adding) return;
    // A place is put on the map looking straight down; tilting stays possible.
    if (reliefView.get().tilted) {
      restore3d.current = true;
      reliefView.update({ tilted: false });
    }
    // The map stays as it is, unless it has yet to show the asked place.
    const start = adding.at ?? userPosition;
    if (!view && start) focus(start, { zoom: PRECISE_ZOOM, pitch: 0 });
    // Only when a new session starts; later map movement belongs to the user.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adding]);

  const here = pickView?.under ?? view?.center ?? null;
  const zoom = pickView?.zoom ?? view?.zoom ?? 0;
  const tooFar = !closeEnough(zoom);
  /** Moves the camera so that a place ends up where the pin goes, clear of the card. */
  const padding = pickView ? cameraPadding(pickView.size, pickView.covered) : NO_PADDING;
  const { draft, gps, position, stage, mode, pin, points, lineWidth, lineKind } = state;
  const drawing: Drawing | null = useMemo(
    () =>
      mode === 'point'
        ? null
        : {
            points,
            widthMetres: mode === 'area' ? 0 : lineWidth,
            color: PolygonUtils.convertFillColorTypeNameToRGBA(lineKind),
          },
    [mode, points, lineWidth, lineKind],
  );
  /** Corners or points needed before the drawing can be used. */
  const fewest = mode === 'area' ? 3 : 2;
  const { selected, drag } = state;
  // Points are only changed close up, where they can be put precisely.
  const handles = useMemo(() => {
    if (stage !== 'pick') return NO_HANDLES;
    if (!drawing) {
      // A dragged marker is left where it was drawn, as the pointer moves it.
      const at = drag?.handle.coordinates ?? pin;
      return at ? [pinHandle(at, tooFar)] : NO_HANDLES;
    }
    if (tooFar) return NO_HANDLES;
    // While one is dragged the others are out of the way, as they would lag behind.
    return drag ? [drag.handle] : drawingHandles(drawing, zoom, selected);
  }, [stage, drawing, pin, tooFar, zoom, selected, drag]);
  // The GPS accuracy applies only while the pin is still on that fix.
  const onFix = gps !== null && pin !== null && distanceMetres(gps.coordinates, pin) < 3;
  const accuracy = onFix ? gps.accuracyMetres : undefined;
  const spot = position ?? pin;
  const nearby = (view?.features ?? [])
    .filter((f) => spot !== null && distanceMetres(f.coordinates, spot) <= DUPLICATE_METRES)
    .map((f) => f.title)
    .filter(Boolean)
    .slice(0, 3);

  const check = checkDraft(draft);
  const complete: Record<FormStep, boolean> = {
    details:
      newLocationSchema.shape.name.safeParse(draft.name.trim()).success &&
      newLocationSchema.shape.description.safeParse(draft.description.trim()).success,
    war: draft.war !== null && draft.builder !== null,
    type: draft.type !== null,
    review: check.place !== undefined,
  };

  const dirty =
    draft.name.trim() !== '' ||
    draft.description.trim() !== '' ||
    draft.war !== null ||
    (mode !== 'point' && points.length > 1);

  /** Moves on to the form, with the place at `at`. */
  function settle(at: Coordinates, formPadding: Padding) {
    update({
      position: at,
      stage: 'details',
      problem: null,
      discarding: false,
      draft: {
        ...draft,
        latitude: at.latitude.toFixed(8),
        longitude: at.longitude.toFixed(8),
      },
    });
    // Measured anew when the card comes back.
    setPickView(null);
    focus(at, { padding: formPadding });
  }

  /** The form's map padding goes with it, so the place is centred again. */
  function leave() {
    // First, so that the move back already heads for the 3D view.
    if (restore3d.current) {
      restore3d.current = false;
      reliefView.update({ tilted: true });
    }
    if (position) focus(position, { padding: NO_PADDING });
    stopAdding();
  }

  function cancel() {
    if (stage !== 'done' && dirty && !state.discarding) update({ discarding: true });
    else leave();
  }

  function repick() {
    update({ stage: 'pick', discarding: false });
    if (position) focus(position, { zoom: Math.max(zoom, PRECISE_ZOOM), padding });
  }

  return {
    ...state,
    active: adding !== null && api !== null,
    zoom,
    tooFar,
    drawing,
    /** The length of the line, or the size of the area. */
    sizeLabel:
      mode === 'area' ? formatArea(areaSize(points)) : formatDistance(lineLength(points)),
    // The points of a drawing were each placed up close; the pin is confirmed up close.
    canConfirm: mode === 'point' ? pin !== null && !tooFar : points.length >= fewest,
    accuracy,
    roughGps: onFix && (accuracy === null || (accuracy ?? 0) > MAX_GPS_ACCURACY_METRES),
    nearby,
    check,
    complete,
    /** No pin yet: one stays in view until the map is close enough to put it down. */
    floating: stage === 'pick' && mode === 'point' && pin === null,
    /** The pin is off the screen or behind the card. */
    lost:
      stage === 'pick' &&
      mode === 'point' &&
      pickView !== null &&
      pin !== null &&
      pickView.pin === pin &&
      !sees(pickView),
    showPin() {
      if (pin) focus(pin, { padding });
    },

    /** Called by the map while it is used as the picker. */
    report(next: PickView) {
      const previous = pickView;
      setPickView(next);
      if (stage !== 'pick' || mode !== 'point') return;
      if (!pin) {
        if (closeEnough(next.zoom)) update({ pin: next.under });
        return;
      }
      if (next.pin !== pin) return;
      // The map moves, not the pin, when it opens out of sight or the card grows over it.
      const opened = previous === null;
      const grownOver =
        previous !== null && previous.pin === pin && sees(previous) && !sameCover(previous, next);
      const hidden = !sees(next) && (opened || grownOver);
      // A position from a link may be far away, so it is also shown close up.
      const linked = opened && adding?.pin && pin === adding.at && !closeEnough(next.zoom);
      if (!hidden && !linked) return;
      focus(pin, {
        zoom: linked ? 17 : undefined,
        padding: cameraPadding(next.size, next.covered),
      });
    },
    /** A press on the map puts the pin there, once the map is close enough. */
    placePin(at: Coordinates) {
      if (tooFar) focus(at, { zoom: PRECISE_ZOOM, padding });
      else update({ pin: at, discarding: false });
    },
    /** Puts the pin at typed coordinates and shows it. */
    placeAt(at: Coordinates) {
      update({ pin: at, discarding: false });
      focus(at, { zoom: Math.max(zoom, 17), padding });
    },
    zoomIn() {
      const at = (mode === 'point' && pin) || here;
      if (at) focus(at, { zoom: Math.max(zoom, 17), padding });
    },
    async locate() {
      update({ locating: true, problem: null });
      const result = await locateOnce();
      if (result.status !== 'ok') {
        update({ locating: false, problem: positionProblem(result) });
        return;
      }
      const { coordinates, accuracyMetres } = result;
      setState((s) => ({
        ...s,
        locating: false,
        gps: { coordinates, accuracyMetres },
        pin: s.mode === 'point' ? coordinates : s.pin,
      }));
      focus(coordinates, { zoom: 18, padding });
    },
    setMode(next: State['mode']) {
      update({ mode: next, discarding: false });
    },
    addPoint(point: Coordinates) {
      if (tooFar) return;
      setState((s) => {
        const widthMetres = s.mode === 'area' ? 0 : s.lineWidth;
        return isOnHandle({ points: s.points, widthMetres, color: '' }, zoom, point)
          ? s
          : edit(s, [...s.points, point]);
      });
    },
    handles,
    /** A marker was pressed or dragged. */
    handle(phase: HandlePhase, handle: DrawingHandle, at: Coordinates) {
      setState((s) => {
        if (handle.kind === 'pin') {
          if (phase === 'press') return s;
          const drag =
            phase === 'start' ? startDrag([], handle, at) : phase === 'end' ? null : s.drag;
          return { ...s, pin: at, drag, discarding: false };
        }
        if (phase === 'start') {
          return { ...edit(s, s.points), drag: startDrag(s.points, handle, at) };
        }
        if (phase !== 'press') {
          if (!s.drag) return s;
          const drag = phase === 'end' ? null : s.drag;
          return { ...s, points: draggedPoints(s.drag, at), drag };
        }
        if (handle.kind === 'point') {
          return { ...s, selected: s.selected === handle.index ? null : handle.index };
        }
        if (handle.kind === 'middle') {
          const { base } = startDrag(s.points, handle, handle.coordinates);
          return edit(s, [...base], handle.index + 1);
        }
        return s;
      });
    },
    removePoint() {
      setState((s) =>
        s.selected === null
          ? s
          : edit(
              s,
              s.points.filter((_, index) => index !== s.selected),
            ),
      );
    },
    undo() {
      setState((s) => {
        const points = s.history.at(-1);
        return points
          ? { ...s, points, history: s.history.slice(0, -1), selected: null, discarding: false }
          : s;
      });
    },
    clearPoints: () => setState((s) => edit(s, [])),
    stepLineWidth(by: number) {
      setState((s) => ({
        ...s,
        lineWidth: Math.min(LINE_WIDTHS.max, Math.max(LINE_WIDTHS.min, s.lineWidth + by)),
      }));
    },
    setLineKind: (kind: LineKind) => update({ lineKind: kind }),
    /** `padding` keeps the place clear of the form. */
    confirm(padding: Padding) {
      const at =
        mode === 'area' ? areaCentre(points) : mode === 'line' ? lineMiddle(points) : pin;
      if (at) settle(at, padding);
    },
    repick,
    change(values: Partial<Draft>) {
      setState((s) => ({ ...s, draft: { ...s.draft, ...values }, discarding: false }));
    },
    goTo(next: FormStep) {
      update({ stage: next, discarding: false, failure: null });
    },
    next() {
      const index = FORM_STEPS.indexOf(stage as FormStep);
      if (index >= 0 && index < FORM_STEPS.length - 1) update({ stage: FORM_STEPS[index + 1] });
    },
    /** One step back; leaves the flow from the first one. */
    back() {
      if (state.discarding) update({ discarding: false });
      else if (stage === 'pick' || stage === 'done') cancel();
      else if (stage === 'details') repick();
      else update({ stage: FORM_STEPS[FORM_STEPS.indexOf(stage) - 1] });
    },
    async submit() {
      if (!api || !check.place || state.sending) return;
      update({ sending: true, failure: null });
      try {
        const createdId = await createLocation(api, {
          ...check.place,
          ...(drawing && { drawing }),
        });
        update({ sending: false, createdId, stage: 'done' });
      } catch (error) {
        update({ sending: false, failure: error instanceof Error ? error.message : '' });
      }
    },
    cancel,
    keep: () => update({ discarding: false }),
    discard: leave,
    addAnother: () => startAdding(position ?? undefined),
  };
}

export type AddPlace = ReturnType<typeof useAddPlace>;
