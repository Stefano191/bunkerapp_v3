import { parsePosition } from '@/features/contributions/new-location-form';
import { DEFAULT_LAYOUT, movePanel, placePanels } from '@/features/panels/panel-layout';

const WIDTHS = { list: 380, details: 420 };

test('docks panels from each edge and reports the room they take', () => {
  const { placements, left, right } = placePanels(DEFAULT_LAYOUT, WIDTHS, 1440, 16);

  expect(placements.map((p) => [p.id, p.left])).toEqual([
    ['list', 16],
    ['details', 1440 - 16 - 420],
  ]);
  expect([left, right]).toEqual([396, 436]);
});

test('moves a panel to the other side, inside or outside what is there', () => {
  const inside = movePanel(DEFAULT_LAYOUT, 'list', 'right');
  expect(placePanels(inside, WIDTHS, 1440, 16).placements.map((p) => p.id)).toEqual([
    'details',
    'list',
  ]);
  expect(placePanels(inside, WIDTHS, 1440, 16).left).toBe(0);

  const outside = movePanel(DEFAULT_LAYOUT, 'list', 'right', 'details');
  expect(placePanels(outside, WIDTHS, 1440, 16).placements[0]).toEqual({
    id: 'list',
    width: 380,
    left: 1440 - 16 - 380,
  });
});

test('reads typed or pasted coordinates', () => {
  const place = { latitude: 52.1, longitude: 4.3 };
  expect(parsePosition('52.1, 4.3')).toEqual(place);
  expect(parsePosition(' 52.1,4.3 ')).toEqual(place);
  expect(parsePosition('52,1 4,3')).toEqual(place);
  expect(parsePosition('52.1; 4.3')).toEqual(place);
  expect(parsePosition('52.1')).toBeNull();
  expect(parsePosition('95, 4')).toBeNull();
});
