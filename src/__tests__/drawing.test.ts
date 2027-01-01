import {
  areaCentre,
  areaSize,
  draggedPoints,
  drawingData,
  drawingHandles,
  isOnHandle,
  isOnPin,
  lineLength,
  lineMiddle,
  startDrag,
} from '@/features/map/drawing';

const west = { latitude: 52, longitude: 5 };
const middle = { latitude: 52, longitude: 5.001 };
const east = { latitude: 52, longitude: 5.004 };

test('places a drawn line halfway along its length, not at its middle point', () => {
  const at = lineMiddle([west, middle, east])!;

  expect(at.longitude).toBeCloseTo(5.002, 6);
  expect(at.latitude).toBe(52);
  expect(lineLength([west, middle, east])).toBeCloseTo(lineLength([west, east]), 3);
});

test('draws points from the first press and a line from the second', () => {
  const types = (points: (typeof west)[]) =>
    drawingData({ points, widthMetres: 10, color: '#000' }).features.map((f) => f.geometry.type);

  expect(types([west])).toEqual(['Point']);
  expect(types([west, east])).toEqual(['LineString', 'Point', 'Point']);
});

test('measures an area and finds its centre', () => {
  const square = [west, east, { ...east, latitude: 52.004 }, { ...west, latitude: 52.004 }];
  const width = lineLength([west, east]);
  const height = lineLength([west, square[3]]);

  expect(areaSize(square) / (width * height)).toBeCloseTo(1, 2);
  expect(areaSize([...square].reverse())).toBeCloseTo(areaSize(square), 3);
  expect(areaCentre(square)!.longitude).toBeCloseTo(5.002, 6);
  expect(areaCentre(square)!.latitude).toBeCloseTo(52.002, 6);
  // Corners on one line have no area, but still a position.
  expect(areaCentre([west, middle, east])!.longitude).toBeCloseTo(5.002, 6);
});

test('closes an area once it has three corners', () => {
  const corner = { latitude: 52.004, longitude: 5 };
  const shape = (points: (typeof west)[]) =>
    drawingData({ points, widthMetres: 0, color: '#000' }).features[0].geometry;

  expect(shape([west, east]).type).toBe('LineString');
  expect(shape([west, east, corner])).toEqual({
    type: 'Polygon',
    coordinates: [
      [
        [5, 52],
        [5.004, 52],
        [5, 52.004],
        [5, 52],
      ],
    ],
  });
});

test('offers a new point between points that are far enough apart, also to close an area', () => {
  const corner = { latitude: 52.004, longitude: 5 };
  const near = { latitude: 52, longitude: 5.00001 };
  const keys = (points: (typeof west)[], widthMetres: number) =>
    drawingHandles({ points, widthMetres, color: '#000' }, 17, null).map((h) => h.key);

  expect(keys([west], 10)).toEqual(['point-0']);
  expect(keys([west, near], 10)).toEqual(['point-0', 'point-1', 'move']);
  expect(keys([west, east, corner], 10)).toEqual([
    'middle-0',
    'point-0',
    'middle-1',
    'point-1',
    'point-2',
    'move',
  ]);
  expect(keys([west, east, corner], 0)).toContain('middle-2');
});

test('tells presses on a marker apart from presses on the map', () => {
  const drawing = { points: [west, east], widthMetres: 10, color: '#000' };

  expect(isOnHandle(drawing, 17, west)).toBe(true);
  expect(isOnHandle(drawing, 17, { latitude: 52, longitude: 5.002 })).toBe(true);
  expect(isOnHandle(drawing, 17, { latitude: 52, longitude: 5.001 })).toBe(false);
});

test('takes a press on the pin, which stands above its position, as not meant for the map', () => {
  const tip = [200, 300];

  expect(isOnPin([200, 260], tip)).toBe(true);
  expect(isOnPin([215, 299], tip)).toBe(true);
  // Beside, below or above the pin, a press moves it.
  expect(isOnPin([230, 280], tip)).toBe(false);
  expect(isOnPin([200, 305], tip)).toBe(false);
  expect(isOnPin([200, 230], tip)).toBe(false);
});

test('drags a point, a new point between two, or the whole shape', () => {
  const move = drawingHandles(
    { points: [west, east], widthMetres: 10, color: '#000' },
    17,
    null,
  ).find((h) => h.kind === 'move')!;
  const to = { latitude: 52.001, longitude: 5.002 };
  const point = { key: 'point-1', kind: 'point' as const, index: 1, coordinates: middle };
  const between = { key: 'middle-0', kind: 'middle' as const, index: 0, coordinates: to };

  expect(draggedPoints(startDrag([west, middle, east], point, middle), to)).toEqual([
    west,
    to,
    east,
  ]);
  expect(draggedPoints(startDrag([west, east], between, middle), to)).toEqual([west, to, east]);

  const moved = draggedPoints(startDrag([west, east], move, west), {
    latitude: 52.001,
    longitude: 5.001,
  });
  expect(moved[0].latitude).toBeCloseTo(52.001, 9);
  expect(moved[1].longitude).toBeCloseTo(5.005, 9);
});
