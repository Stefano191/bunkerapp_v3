/** The photo being edited: what is kept, crop handles, drawing and zooming. */
import {
  BlendMode,
  Canvas,
  ClipOp,
  PaintStyle,
  Picture,
  Skia,
  StrokeCap,
  type SkCanvas,
  type SkRect,
} from '@shopify/react-native-skia';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import {
  GestureDetector,
  usePanGesture,
  useSimultaneousGestures,
} from 'react-native-gesture-handler';

import { follow, measure, type Finger, type Grip } from '../zoom';
import { vignetteAmount } from './color';
import { Action } from './controls';
import {
  dragCrop,
  frameSize,
  fromOutput,
  toOutput,
  type Crop,
  type Handle,
  type Point,
  type Size,
} from './geometry';
import { drawPhoto, drawVignette, type Scene } from './render';
import { effectiveCrop, INITIAL_STATE, ratioValue, type EditState, type Mark } from './state';

export type Tool = 'crop' | 'adjust' | 'filter' | 'draw' | 'size';

export type DrawSettings = {
  kind: Mark['kind'];
  color: string;
  /** Line thickness and blur brush size, as a share of the photo's long edge. */
  width: number;
  brush: number;
};

type Zoom = { scale: number; x: number; y: number };
const NO_ZOOM: Zoom = { scale: 1, x: 0, y: 0 };
const MAX_ZOOM = 8;
const GRAB = 30;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Keeps browsers from zooming or scrolling the page while drawing and pinching. */
const NO_BROWSER_GESTURES =
  Platform.OS === 'web'
    ? ({ touchAction: 'none', userSelect: 'none' } as unknown as ViewStyle)
    : null;

/** Where everything lands on a canvas of the given size. */
function place(state: EditState, source: Size, canvas: Size, cropping: boolean, zoom: Zoom) {
  const frame = frameSize(source, state.turns);
  const crop = effectiveCrop(state, source);
  const padding = cropping ? 24 : 12;
  const area = cropping ? frame : crop;
  const fit = Math.max(
    0.0001,
    Math.min((canvas.width - padding * 2) / area.width, (canvas.height - padding * 2) / area.height),
  );
  const scale = cropping ? fit : fit * zoom.scale;
  const centre = {
    x: canvas.width / 2 + (cropping ? 0 : zoom.x),
    y: canvas.height / 2 + (cropping ? 0 : zoom.y),
  };
  const focus = cropping ? { x: 0, y: 0 } : { x: crop.x, y: crop.y };
  const box = {
    x: centre.x + (crop.x - focus.x - crop.width / 2) * scale,
    y: centre.y + (crop.y - focus.y - crop.height / 2) * scale,
    width: crop.width * scale,
    height: crop.height * scale,
  };
  return { frame, crop, scale, fit, centre, focus, box };
}

type Placed = ReturnType<typeof place>;
type Box = Placed['box'];

/** The crop handle under a point, or `move` inside the crop. */
function handleAt(box: Box, point: Point): Handle | null {
  const { x, y } = point;
  const left = box.x;
  const right = box.x + box.width;
  const top = box.y;
  const bottom = box.y + box.height;
  if (x < left - GRAB || x > right + GRAB || y < top - GRAB || y > bottom + GRAB) return null;
  // Small crops keep a movable middle.
  const reachX = Math.min(GRAB, box.width / 3);
  const reachY = Math.min(GRAB, box.height / 3);
  const horizontal = x < left + reachX ? 'w' : x > right - reachX ? 'e' : '';
  const vertical = y < top + reachY ? 'n' : y > bottom - reachY ? 's' : '';
  return ((vertical + horizontal) as Handle) || 'move';
}

const CURSORS: Record<Handle, string> = {
  move: 'move',
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  nw: 'nwse-resize',
  se: 'nwse-resize',
};

function rgba(color: string, style = PaintStyle.Fill, width = 1) {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setColor(Skia.Color(color));
  paint.setStyle(style);
  paint.setStrokeWidth(width);
  paint.setStrokeCap(StrokeCap.Square);
  return paint;
}

/** Dims everything outside the kept area; a circle for round crops. */
function dim(canvas: SkCanvas, box: Box, size: Size, round: boolean, shade: string) {
  canvas.saveLayer();
  canvas.drawRect(Skia.XYWHRect(0, 0, size.width, size.height), rgba(shade));
  const clear = rgba('#000000');
  clear.setBlendMode(BlendMode.Clear);
  if (round) {
    canvas.drawCircle(box.x + box.width / 2, box.y + box.height / 2, box.width / 2, clear);
  } else {
    canvas.drawRect(Skia.XYWHRect(box.x, box.y, box.width, box.height), clear);
  }
  canvas.restore();
}

function drawCropFrame(canvas: SkCanvas, box: Box, size: Size, round: boolean) {
  dim(canvas, box, size, round, 'rgba(8,10,12,0.68)');
  const { x, y, width, height } = box;
  const grid = rgba('rgba(255,255,255,0.42)', PaintStyle.Stroke, 1);
  for (const third of [1 / 3, 2 / 3]) {
    canvas.drawLine(x + width * third, y, x + width * third, y + height, grid);
    canvas.drawLine(x, y + height * third, x + width, y + height * third, grid);
  }
  canvas.drawRect(Skia.XYWHRect(x, y, width, height), rgba('rgba(255,255,255,0.9)', 1, 1));
  if (round) canvas.drawCircle(x + width / 2, y + height / 2, width / 2, rgba('#ffffff', 1, 1.5));
  const handle = rgba('#ffffff', PaintStyle.Stroke, 4);
  const corner = Math.min(22, width / 3, height / 3);
  for (const [cx, cy, dx, dy] of [
    [x, y, 1, 1],
    [x + width, y, -1, 1],
    [x, y + height, 1, -1],
    [x + width, y + height, -1, -1],
  ]) {
    canvas.drawLine(cx - dx, cy - dy, cx + corner * dx, cy - dy, handle);
    canvas.drawLine(cx - dx, cy - dy, cx - dx, cy + corner * dy, handle);
  }
  const bar = Math.min(13, width / 6, height / 6);
  const midX = x + width / 2;
  const midY = y + height / 2;
  canvas.drawLine(midX - bar, y - 1, midX + bar, y - 1, handle);
  canvas.drawLine(midX - bar, y + height + 1, midX + bar, y + height + 1, handle);
  canvas.drawLine(x - 1, midY - bar, x - 1, midY + bar, handle);
  canvas.drawLine(x + width + 1, midY - bar, x + width + 1, midY + bar, handle);
}

const rectOf = (box: Box): SkRect => Skia.XYWHRect(box.x, box.y, box.width, box.height);

type Props = {
  scene: Scene;
  state: EditState;
  tool: Tool;
  drawing: DrawSettings;
  comparing: boolean;
  round?: boolean;
  onDraft: (state: EditState | null) => void;
  onCommit: (state: EditState) => void;
};

export function Preview({
  scene,
  state,
  tool,
  drawing,
  comparing,
  round = false,
  onDraft,
  onCommit,
}: Props) {
  const { t } = useTranslation();
  const { source } = scene;
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(NO_ZOOM);
  const [live, setLive] = useState<Mark | null>(null);
  const [cursor, setCursor] = useState<string>();

  const container = useRef<ComponentRef<typeof View>>(null);
  // React Native Skia's web canvas declares its pixels as Display P3, which would
  // show the photo more saturated than the saved file.
  const [srgb, setSrgb] = useState(Platform.OS !== 'web');
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const canvas = (container.current as unknown as HTMLElement).querySelector('canvas');
    const apply = () => {
      const gl = canvas?.getContext('webgl2') ?? canvas?.getContext('webgl');
      if (gl) gl.drawingBufferColorSpace = 'srgb';
      // Draws again in the corrected colour space.
      requestAnimationFrame(() => setSrgb(true));
    };
    apply();
    canvas?.addEventListener('webglcontextrestored', apply);
    return () => canvas?.removeEventListener('webglcontextrestored', apply);
  }, []);

  const cropping = tool === 'crop' && !comparing;
  // A new shape of picture is shown whole again.
  const shape = `${state.turns}${state.flip}${state.angle}${JSON.stringify(state.crop)}${tool === 'crop'}`;
  const [zoomedShape, setZoomedShape] = useState(shape);
  if (zoomedShape !== shape) {
    setZoomedShape(shape);
    setZoom(NO_ZOOM);
  }

  const shown = comparing ? INITIAL_STATE : state;
  const view = place(shown, source, size, cropping, comparing ? NO_ZOOM : zoom);

  const picture = useMemo(() => {
    const edit = comparing ? INITIAL_STATE : live ? { ...state, marks: [...state.marks, live] } : state;
    const at = place(edit, source, size, cropping, comparing ? NO_ZOOM : zoom);
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, size.width, size.height));
    if (size.width > 0 && size.height > 0 && srgb) {
      canvas.save();
      if (!cropping) canvas.clipRect(rectOf(at.box), ClipOp.Intersect, true);
      drawPhoto(canvas, scene, edit, at);
      drawVignette(canvas, rectOf(at.box), vignetteAmount(edit));
      canvas.restore();
      if (cropping) drawCropFrame(canvas, at.box, size, round);
      else if (round && !comparing) dim(canvas, at.box, size, true, 'rgba(8,10,12,0.6)');
    }
    return recorder.finishRecordingAsPicture();
  }, [comparing, live, state, source, size, cropping, zoom, scene, round, srgb]);

  // Freed a little later, so a redraw in flight never meets a deleted picture.
  useEffect(
    () => () => {
      setTimeout(() => picture.dispose(), 500);
    },
    [picture],
  );

  /** Applies a zoom, never moving the picture out of sight. */
  const keepInView = (next: Zoom) => {
    let kept = NO_ZOOM;
    if (next.scale > 1.001) {
      const width = view.crop.width * view.fit * next.scale;
      const height = view.crop.height * view.fit * next.scale;
      const limitX = Math.max(0, (width - size.width) / 2 + 40);
      const limitY = Math.max(0, (height - size.height) / 2 + 40);
      kept = {
        scale: next.scale,
        x: clamp(next.x, -limitX, limitX),
        y: clamp(next.y, -limitY, limitY),
      };
    }
    zoomRef.current = kept;
    setZoom(kept);
  };

  /** Zooms keeping what is under `at` (a point on the canvas) in place. */
  const zoomTo = (scale: number, at: Point) => {
    const next = clamp(scale, 1, MAX_ZOOM);
    const { x, y, scale: from } = zoomRef.current;
    const ratio = next / from;
    const dx = at.x - size.width / 2;
    const dy = at.y - size.height / 2;
    keepInView({ scale: next, x: dx - (dx - x) * ratio, y: dy - (dy - y) * ratio });
  };

  // --- Crop handles ------------------------------------------------------------

  const cropDrag = useRef<{
    handle: Handle;
    start: Point;
    crop: Crop;
    result: EditState | null;
  } | null>(null);

  const cropPan = usePanGesture({
    enabled: cropping,
    runOnJS: true,
    minDistance: 1,
    maxPointers: 1,
    onBegin: (event) => {
      const handle = handleAt(view.box, event);
      cropDrag.current = handle
        ? { handle, start: { x: event.x, y: event.y }, crop: view.crop, result: null }
        : null;
    },
    onUpdate: (event) => {
      const drag = cropDrag.current;
      if (!drag) return;
      const short = Math.min(view.frame.width, view.frame.height);
      const crop = dragCrop(
        drag.crop,
        drag.handle,
        (event.x - drag.start.x) / view.scale,
        (event.y - drag.start.y) / view.scale,
        {
          frame: view.frame,
          angle: state.angle,
          ratio: ratioValue(state.ratio, view.frame),
          min: Math.max(16, short * 0.08),
        },
      );
      drag.result = { ...state, crop };
      onDraft(drag.result);
    },
    onFinalize: () => {
      const result = cropDrag.current?.result;
      cropDrag.current = null;
      if (result) onCommit(result);
    },
  });

  // --- Drawing, dragging and pinching ----------------------------------------------

  const zoomRef = useRef(zoom);
  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);
  const spaceHeld = useRef(false);
  const drawingNow = tool === 'draw' && !comparing;
  const freehand = drawing.kind === 'pen' || drawing.kind === 'blur' || drawing.kind === 'pixelate';

  const onPhoto = (point: Point): Point =>
    fromOutput(
      {
        x: (point.x - view.centre.x) / view.scale + view.focus.x,
        y: (point.y - view.centre.y) / view.scale + view.focus.y,
      },
      source,
      state,
    );

  const markAt = (from: Point, to: Point, previous: Mark | null): Mark => {
    const long = Math.max(source.width, source.height);
    const soft = drawing.kind === 'blur' || drawing.kind === 'pixelate';
    const width = (soft ? drawing.brush : drawing.width) * long;
    const color = drawing.color;
    const point = onPhoto(to);
    switch (drawing.kind) {
      case 'pen':
      case 'blur':
      case 'pixelate': {
        const points =
          previous && 'points' in previous
            ? previous.points
            : [onPhoto(from).x, onPhoto(from).y];
        return { kind: drawing.kind, color, width, points: [...points, point.x, point.y] };
      }
      case 'arrow':
        return { kind: 'arrow', color, width, from: onPhoto(from), to: point };
      default: {
        // Shapes are upright on screen: measured there, then stored on the photo.
        const a = toOutput(onPhoto(from), source, state);
        const b = toOutput(point, source, state);
        const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const centre = fromOutput(middle, source, state);
        const across = fromOutput({ x: middle.x + 100, y: middle.y }, source, state);
        return {
          kind: drawing.kind,
          color,
          width,
          centre,
          rx: Math.abs(b.x - a.x) / 2,
          ry: Math.abs(b.y - a.y) / 2,
          tilt: (Math.atan2(across.y - centre.y, across.x - centre.x) * 180) / Math.PI,
        };
      }
    }
  };

  const addMark = (mark: Mark) => onCommit({ ...state, marks: [...state.marks, mark] });

  /** One touch, from the first finger down until the last one is lifted. */
  const touch = useRef<{
    start: Point;
    /** The last point added to a line. */
    last: Point;
    moving: boolean;
    /** Two fingers zoom and never draw, also after one of them is lifted. */
    multi: boolean;
    mark: Mark | null;
    fingers: string;
    grip: Grip | null;
    cancelled: boolean;
  } | null>(null);

  const track = (fingers: Finger[]) => {
    const current = touch.current;
    if (!current || fingers.length === 0) return;
    const point = { x: fingers[0].x, y: fingers[0].y };
    if (fingers.length > 1 && !current.multi) {
      current.multi = true;
      current.mark = null;
      setLive(null);
    }
    current.moving ||=
      current.multi || Math.hypot(point.x - current.start.x, point.y - current.start.y) >= 3;
    if (!current.moving) return;
    if (drawingNow && !current.multi && !spaceHeld.current) {
      // Points closer than this add nothing to the line.
      if (current.mark && Math.hypot(point.x - current.last.x, point.y - current.last.y) < 2) return;
      current.mark = markAt(current.start, point, current.mark);
      current.last = point;
      setLive(current.mark);
      return;
    }
    if (!current.multi && zoomRef.current.scale <= 1) return;
    const middle = { x: size.width / 2, y: size.height / 2 };
    const ids = fingers
      .map((finger) => finger.id)
      .sort()
      .join();
    // A finger joined or left: take hold of the photo as it is now, so nothing jumps.
    if (ids !== current.fingers || !current.grip) {
      current.fingers = ids;
      current.grip = { ...measure(fingers, middle), from: zoomRef.current };
      return;
    }
    keepInView(follow(current.grip, fingers, middle, 1, MAX_ZOOM));
  };

  const navigate = usePanGesture({
    enabled: !cropping && !comparing,
    runOnJS: true,
    onTouchesDown: (event) => {
      if (event.allTouches.length === event.changedTouches.length) {
        const { x, y } = event.allTouches[0];
        touch.current = {
          start: { x, y },
          last: { x, y },
          moving: false,
          multi: false,
          mark: null,
          fingers: '',
          grip: null,
          cancelled: false,
        };
      }
      track(event.allTouches);
    },
    onTouchesMove: (event) => track(event.allTouches),
    onTouchesUp: (event) =>
      track(
        event.allTouches.filter(
          (finger) => !event.changedTouches.some((lifted) => lifted.id === finger.id),
        ),
      ),
    onTouchesCancel: () => {
      if (touch.current) touch.current.cancelled = true;
    },
    onFinalize: () => {
      const done = touch.current;
      touch.current = null;
      setLive(null);
      if (!done || done.cancelled || done.multi || !drawingNow) return;
      if (done.mark) {
        addMark(done.mark);
      } else if (freehand && !done.moving) {
        const mark = markAt(done.start, done.start, null);
        if ('points' in mark) addMark({ ...mark, points: mark.points.slice(0, 2) });
      }
    },
  });

  const gesture = useSimultaneousGestures(cropPan, navigate);

  // --- Mouse and keyboard ----------------------------------------------------------

  const pointer = useRef({
    wheel: (_event: WheelEvent) => {},
    hover: (_point: Point) => {},
  });
  useEffect(() => {
    pointer.current = {
      wheel: (event) => {
        if (cropping || comparing) return;
        event.preventDefault();
        const bounds = (container.current as unknown as HTMLElement).getBoundingClientRect();
        const at = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
        const factor = Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0015));
        zoomTo(zoomRef.current.scale * factor, at);
      },
      hover: (point) => {
        const handle = cropping ? handleAt(view.box, point) : null;
        setCursor(
          cropping
            ? handle
              ? CURSORS[handle]
              : 'default'
            : drawingNow
              ? 'crosshair'
              : zoom.scale > 1
                ? 'grab'
                : 'default',
        );
      },
    };
  });
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = container.current as unknown as HTMLElement;
    const wheel = (event: WheelEvent) => pointer.current.wheel(event);
    const hover = (event: PointerEvent) => {
      if (event.buttons) return;
      const bounds = node.getBoundingClientRect();
      pointer.current.hover({ x: event.clientX - bounds.left, y: event.clientY - bounds.top });
    };
    const space = (event: KeyboardEvent) => {
      if (event.code === 'Space') spaceHeld.current = event.type === 'keydown';
    };
    node.addEventListener('wheel', wheel, { passive: false });
    node.addEventListener('pointermove', hover);
    window.addEventListener('keydown', space);
    window.addEventListener('keyup', space);
    return () => {
      node.removeEventListener('wheel', wheel);
      node.removeEventListener('pointermove', hover);
      window.removeEventListener('keydown', space);
      window.removeEventListener('keyup', space);
    };
  }, []);

  return (
    <View style={styles.fill}>
      <GestureDetector gesture={gesture}>
        <View
          ref={container}
          collapsable={false}
          accessibilityLabel={t('app.editor.canvas')}
          style={[
            styles.fill,
            NO_BROWSER_GESTURES,
            cursor ? ({ cursor } as unknown as ViewStyle) : null,
          ]}
          onLayout={(event) =>
            setSize({
              width: event.nativeEvent.layout.width,
              height: event.nativeEvent.layout.height,
            })
          }>
          <Canvas style={styles.fill} colorSpace="srgb">
            <Picture picture={picture} />
          </Canvas>
        </View>
      </GestureDetector>
      {zoom.scale > 1 && !cropping && !comparing && (
        <View style={styles.fit}>
          <Action icon="fit" label={t('app.editor.fit')} onPress={() => setZoom(NO_ZOOM)} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, alignSelf: 'stretch' },
  fit: {
    position: 'absolute',
    right: 12,
    top: 12,
    borderRadius: 22,
    backgroundColor: 'rgba(32,33,36,0.85)',
  },
});
