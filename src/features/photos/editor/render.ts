/**
 * Draws an edit with Skia, the same way for the preview and the exported file.
 * Only loaded with the editor.
 */
import {
  BlendMode,
  ClipOp,
  FilterMode,
  MipmapMode,
  PaintStyle,
  Skia,
  StrokeCap,
  StrokeJoin,
  TileMode,
  type SkCanvas,
  type SkImage,
  type SkPaint,
  type SkPath,
  type SkRect,
} from '@shopify/react-native-skia';

import { colorMatrix, vignetteAmount } from './color';
import type { Point, Size } from './geometry';
import { effectiveCrop, type EditState, type Mark } from './state';

export type SoftKind = 'blur' | 'pixelate';

export type Scene = {
  /** The photo at any resolution; `source` is the size the edit is expressed in. */
  photo: SkImage;
  source: Size;
  /** Blurred or pixelated copies of the photo, made once per strength. */
  soft: (kind: SoftKind, blocks: number) => SkImage;
};

/** Where the turned picture goes: the output point `focus` lands on `centre`. */
export type View = { scale: number; centre: Point; focus: Point };

const BLOCK_STEPS = [48, 36, 24, 16, 12];

/** Blocks along the long edge for a brush: wider brushes hide more coarsely. */
export function blocksFor(width: number, source: Size): number {
  const long = Math.max(source.width, source.height);
  const wanted = long / Math.max(long / 48, width / 3);
  return BLOCK_STEPS.find((blocks) => blocks <= wanted + 0.5) ?? 12;
}

const rectOf = (image: SkImage) => Skia.XYWHRect(0, 0, image.width(), image.height());

// A paint is always given: on devices, Skia rejects `undefined` there.
function resample(image: SkImage, width: number, height: number, paint = Skia.Paint()): SkImage {
  const surface = Skia.Surface.Make(width, height);
  if (!surface) throw new Error('No drawing surface');
  surface
    .getCanvas()
    .drawImageRectOptions(
      image,
      rectOf(image),
      Skia.XYWHRect(0, 0, width, height),
      FilterMode.Linear,
      MipmapMode.None,
      paint,
    );
  surface.flush();
  const result = surface.makeImageSnapshot();
  surface.dispose();
  return result;
}

/** A smaller copy, halving step by step so fine detail does not turn into noise. */
export function downscale(image: SkImage, width: number, height: number): SkImage {
  let current = image;
  const replace = (next: SkImage) => {
    if (current !== image) current.dispose();
    current = next;
  };
  while (current.width() >= width * 2 && current.height() >= height * 2) {
    replace(resample(current, Math.round(current.width() / 2), Math.round(current.height() / 2)));
  }
  if (current.width() !== width || current.height() !== height) {
    replace(resample(current, width, height));
  }
  return current;
}

export function makeSoft(photo: SkImage, source: Size, kind: SoftKind, blocks: number): SkImage {
  const ratio = blocks / Math.max(source.width, source.height);
  const detail = kind === 'blur' ? 2 : 1;
  const width = Math.max(2, Math.round(source.width * ratio * detail));
  const height = Math.max(2, Math.round(source.height * ratio * detail));
  const small = downscale(photo, width, height);
  if (kind === 'pixelate') return small;
  const paint = Skia.Paint();
  paint.setImageFilter(Skia.ImageFilter.MakeBlur(1.4, 1.4, TileMode.Clamp, null));
  const blurred = resample(small, width, height, paint);
  if (small !== photo) small.dispose();
  return blurred;
}

/** A line through the points, rounded between them. */
function linePath(points: number[]): SkPath {
  const path = Skia.PathBuilder.Make();
  path.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length - 2; i += 2) {
    const x = points[i];
    const y = points[i + 1];
    path.quadTo(x, y, (x + points[i + 2]) / 2, (y + points[i + 3]) / 2);
  }
  if (points.length >= 4) path.lineTo(points.at(-2)!, points.at(-1)!);
  return path.build();
}

function strokePaint(color: string, width: number): SkPaint {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setColor(Skia.Color(color));
  paint.setStyle(PaintStyle.Stroke);
  paint.setStrokeWidth(width);
  paint.setStrokeCap(StrokeCap.Round);
  paint.setStrokeJoin(StrokeJoin.Round);
  return paint;
}

function fillPaint(color: string): SkPaint {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setColor(Skia.Color(color));
  return paint;
}

function drawStroke(canvas: SkCanvas, points: number[], color: string, width: number) {
  // A tap leaves a dot.
  if (points.length < 4) {
    canvas.drawCircle(points[0], points[1], width / 2, fillPaint(color));
    return;
  }
  canvas.drawPath(linePath(points), strokePaint(color, width));
}

function drawMark(canvas: SkCanvas, mark: Mark) {
  switch (mark.kind) {
    case 'pen':
      drawStroke(canvas, mark.points, mark.color, mark.width);
      break;
    case 'arrow': {
      const { from, to, width, color } = mark;
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      if (length < 1) return;
      const ux = (to.x - from.x) / length;
      const uy = (to.y - from.y) / length;
      const head = Math.min(length * 0.7, width * 4);
      const base = { x: to.x - ux * head, y: to.y - uy * head };
      canvas.drawLine(from.x, from.y, base.x, base.y, strokePaint(color, width));
      const triangle = Skia.PathBuilder.Make();
      triangle.moveTo(to.x, to.y);
      triangle.lineTo(base.x - uy * head * 0.6, base.y + ux * head * 0.6);
      triangle.lineTo(base.x + uy * head * 0.6, base.y - ux * head * 0.6);
      triangle.close();
      const path = triangle.build();
      canvas.drawPath(path, fillPaint(color));
      canvas.drawPath(path, strokePaint(color, width * 0.5));
      break;
    }
    case 'ellipse':
    case 'rect': {
      const { centre, rx, ry, tilt, color, width } = mark;
      canvas.save();
      canvas.translate(centre.x, centre.y);
      canvas.rotate(tilt, 0, 0);
      const bounds = Skia.XYWHRect(-rx, -ry, rx * 2, ry * 2);
      if (mark.kind === 'ellipse') canvas.drawOval(bounds, strokePaint(color, width));
      else canvas.drawRect(bounds, strokePaint(color, width));
      canvas.restore();
      break;
    }
  }
}

/** Blur and pixelate strokes reveal a softened copy of the photo where painted. */
function drawSoftened(
  canvas: SkCanvas,
  scene: Scene,
  state: EditState,
  bounds: SkRect,
  photoPaint: SkPaint,
) {
  for (const kind of ['blur', 'pixelate'] as const) {
    const strokes = state.marks.flatMap((mark) => (mark.kind === kind ? [mark] : []));
    for (const blocks of new Set(strokes.map((s) => blocksFor(s.width, scene.source)))) {
      const soft = scene.soft(kind, blocks);
      canvas.saveLayer();
      canvas.save();
      canvas.clipRect(bounds, ClipOp.Intersect, true);
      for (const stroke of strokes) {
        if (blocksFor(stroke.width, scene.source) === blocks) {
          drawStroke(canvas, stroke.points, '#ffffff', stroke.width);
        }
      }
      const paint = photoPaint.copy();
      paint.setBlendMode(BlendMode.SrcIn);
      if (kind === 'pixelate') {
        canvas.drawImageRectOptions(
          soft,
          rectOf(soft),
          bounds,
          FilterMode.Nearest,
          MipmapMode.None,
          paint,
        );
      } else {
        canvas.drawImageRectCubic(soft, rectOf(soft), bounds, 1 / 3, 1 / 3, paint);
      }
      canvas.restore();
      canvas.restore();
    }
  }
}

/** The photo with colour changes and drawings, placed by `view`. */
export function drawPhoto(canvas: SkCanvas, scene: Scene, state: EditState, view: View) {
  const { photo, source } = scene;
  canvas.save();
  canvas.translate(view.centre.x, view.centre.y);
  canvas.scale(view.scale, view.scale);
  canvas.translate(-view.focus.x, -view.focus.y);
  canvas.rotate(state.angle, 0, 0);
  canvas.rotate(state.turns * 90, 0, 0);
  canvas.scale(state.flip ? -1 : 1, 1);
  canvas.translate(-source.width / 2, -source.height / 2);

  const bounds = Skia.XYWHRect(0, 0, source.width, source.height);
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  const matrix = colorMatrix(state);
  if (matrix) paint.setColorFilter(Skia.ColorFilter.MakeMatrix(matrix));
  canvas.drawImageRectOptions(
    photo,
    rectOf(photo),
    bounds,
    FilterMode.Linear,
    MipmapMode.Linear,
    paint,
  );
  drawSoftened(canvas, scene, state, bounds, paint);
  for (const mark of state.marks) drawMark(canvas, mark);
  canvas.restore();
}

/** Darkens the corners of the result. */
export function drawVignette(canvas: SkCanvas, area: SkRect, amount: number) {
  if (amount <= 0) return;
  const paint = Skia.Paint();
  const shade = (alpha: number) => Skia.Color(`rgba(0,0,0,${alpha.toFixed(3)})`);
  paint.setShader(
    Skia.Shader.MakeRadialGradient(
      { x: 0, y: 0 },
      Math.SQRT2,
      [shade(0), shade(0), shade(amount * 0.85)],
      [0, 0.4, 1],
      TileMode.Clamp,
    ),
  );
  canvas.save();
  canvas.translate(area.x + area.width / 2, area.y + area.height / 2);
  canvas.scale(area.width / 2, area.height / 2);
  canvas.drawRect(Skia.XYWHRect(-1, -1, 2, 2), paint);
  canvas.restore();
}

/** Draws the finished picture onto a surface of `size`; `region` is the part seen. */
export function paintResult(
  scene: Scene,
  state: EditState,
  size: Size,
  region: Size = size,
): SkImage {
  const crop = effectiveCrop(state, scene.source);
  const surface = Skia.Surface.Make(region.width, region.height);
  if (!surface) throw new Error('No drawing surface');
  const canvas = surface.getCanvas();
  // JPEG has no transparency.
  canvas.drawColor(Skia.Color('#ffffff'));
  // A hair larger, so rounding never leaves a white edge.
  const scale = Math.max(size.width / crop.width, size.height / crop.height) * 1.001;
  const centre = { x: region.width / 2, y: region.height / 2 };
  drawPhoto(canvas, scene, state, { scale, centre, focus: { x: crop.x, y: crop.y } });
  drawVignette(
    canvas,
    Skia.XYWHRect(centre.x - size.width / 2, centre.y - size.height / 2, size.width, size.height),
    vignetteAmount(state),
  );
  surface.flush();
  const image = surface.makeImageSnapshot();
  surface.dispose();
  return image;
}

/** The edited photo at `size`. */
export function renderResult(scene: Scene, state: EditState, size: Size): SkImage {
  const crop = effectiveCrop(state, scene.source);
  // Much smaller results are drawn large and then reduced, which keeps them sharp.
  if (size.width >= crop.width / 2) return paintResult(scene, state, size);
  const large = paintResult(scene, state, {
    width: Math.round(crop.width),
    height: Math.round(crop.height),
  });
  const result = downscale(large, size.width, size.height);
  large.dispose();
  return result;
}

/** A rough file size, from encoding a piece of the result at its final scale. */
export function estimateBytes(
  scene: Scene,
  state: EditState,
  size: Size,
  format: number,
  quality: number,
): number {
  const tile = {
    width: Math.min(360, size.width),
    height: Math.min(360, size.height),
  };
  const image = paintResult(scene, state, size, tile);
  const bytes = image.encodeToBytes(format, quality).length;
  image.dispose();
  return (bytes / (tile.width * tile.height)) * size.width * size.height;
}
