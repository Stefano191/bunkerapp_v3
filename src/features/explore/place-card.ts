/** Keeps a floating card on screen and clear of what else is there. */
export type Rect = { x: number; y: number; width: number; height: number };
export type Point = { x: number; y: number };
export type Size = { width: number; height: number };

/** A position measured from the nearest corner, so that it holds when the window changes. */
export type Anchor = { right: boolean; bottom: boolean; x: number; y: number };

export const CARD_GAP = 8;

export function toAnchor(position: Point, size: Size, area: Size): Anchor {
  const right = position.x + size.width / 2 > area.width / 2;
  const bottom = position.y + size.height / 2 > area.height / 2;
  return {
    right,
    bottom,
    x: right ? area.width - position.x - size.width : position.x,
    y: bottom ? area.height - position.y - size.height : position.y,
  };
}

export function fromAnchor(anchor: Anchor, size: Size, area: Size): Point {
  return {
    x: anchor.right ? area.width - anchor.x - size.width : anchor.x,
    y: anchor.bottom ? area.height - anchor.y - size.height : anchor.y,
  };
}

export const overlaps = (a: Rect, b: Rect, gap = CARD_GAP) =>
  a.x < b.x + b.width + gap &&
  a.x + a.width + gap > b.x &&
  a.y < b.y + b.height + gap &&
  a.y + a.height + gap > b.y;

/** The spot nearest to `wanted` that is on screen and covers no obstacle. */
export function placeCard(
  wanted: Point,
  size: Size,
  area: Size,
  obstacles: readonly Rect[],
): Point {
  const within = (value: number, most: number) =>
    Math.round(Math.min(Math.max(value, CARD_GAP), Math.max(CARD_GAP, most)));
  const clamp = ({ x, y }: Point) => ({
    x: within(x, area.width - size.width - CARD_GAP),
    y: within(y, area.height - size.height - CARD_GAP),
  });
  // The best spot is the wanted one, or else flush against an obstacle or an edge.
  const xs = [wanted.x, 0, area.width];
  const ys = [wanted.y, 0, area.height];
  for (const o of obstacles) {
    xs.push(o.x - size.width - CARD_GAP, o.x + o.width + CARD_GAP);
    ys.push(o.y - size.height - CARD_GAP, o.y + o.height + CARD_GAP);
  }
  const distance = (p: Point) => (p.x - wanted.x) ** 2 + (p.y - wanted.y) ** 2;
  let best: Point | null = null;
  for (const x of xs) {
    for (const y of ys) {
      const spot = clamp({ x, y });
      if (best && distance(spot) >= distance(best)) continue;
      if (obstacles.some((o) => overlaps({ ...spot, ...size }, o, CARD_GAP - 1))) continue;
      best = spot;
    }
  }
  // Only a window too small for everything leaves no free spot.
  return best ?? clamp(wanted);
}
