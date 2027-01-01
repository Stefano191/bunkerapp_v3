export type PanelId = 'list' | 'details' | 'add';
export type Side = 'left' | 'right';

export type PanelLayout = {
  /** Per side, the first panel in this order sits nearest the screen edge. */
  order: PanelId[];
  side: Record<PanelId, Side>;
  collapsed: Record<PanelId, boolean>;
};

export const DEFAULT_LAYOUT: PanelLayout = {
  order: ['list', 'details', 'add'],
  side: { list: 'left', details: 'right', add: 'right' },
  collapsed: { list: false, details: false, add: false },
};

/**
 * Docks a panel on a side. It goes outside (nearer the edge than) the panel in
 * `before`, or innermost when `before` is undefined.
 */
export function movePanel(
  layout: PanelLayout,
  id: PanelId,
  side: Side,
  before?: PanelId,
): PanelLayout {
  const order = layout.order.filter((other) => other !== id);
  const index = before ? order.indexOf(before) : -1;
  order.splice(index < 0 ? order.length : index, 0, id);
  return { ...layout, order, side: { ...layout.side, [id]: side } };
}

export type Placement = { id: PanelId; width: number; left: number };

/** Horizontal positions of the open panels, plus the room each side takes. */
export function placePanels(
  layout: PanelLayout,
  widths: Partial<Record<PanelId, number>>,
  screenWidth: number,
  gap: number,
): { placements: Placement[]; left: number; right: number } {
  const used = { left: 0, right: 0 };
  const placements: Placement[] = [];
  for (const id of layout.order) {
    const width = widths[id];
    if (width === undefined) continue;
    const side = layout.side[id];
    const offset = used[side] + gap;
    placements.push({
      id,
      width,
      left: side === 'left' ? offset : screenWidth - offset - width,
    });
    used[side] = offset + width;
  }
  return { placements, left: used.left, right: used.right };
}
