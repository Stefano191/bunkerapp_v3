import { fromAnchor, overlaps, placeCard, toAnchor } from '@/features/explore/place-card';

const area = { width: 1440, height: 900 };
const card = { width: 360, height: 300 };
const list = { x: 16, y: 16, width: 380, height: 190 };
const listMoved = { ...list, x: area.width - 16 - 380 };

test('stays where it was put when that spot is free', () => {
  expect(placeCard({ x: 500, y: 400 }, card, area, [list])).toEqual({ x: 500, y: 400 });
});

test('is never off screen', () => {
  expect(placeCard({ x: 5000, y: -40 }, card, area, [])).toEqual({ x: 1072, y: 8 });
});

test('steps aside for a panel that moves onto it', () => {
  const wanted = { x: 1050, y: 60 };
  const spot = placeCard(wanted, card, area, [listMoved]);

  expect(overlaps({ ...spot, ...card }, listMoved, 0)).toBe(false);
  expect(spot).toEqual({ x: 1050, y: 214 });
});

test('keeps to its corner when the window shrinks', () => {
  const anchor = toAnchor({ x: 1064, y: 584 }, card, area);

  expect(fromAnchor(anchor, card, { width: 1000, height: 700 })).toEqual({ x: 624, y: 384 });
});
