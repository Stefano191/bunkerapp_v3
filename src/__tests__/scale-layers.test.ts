import { fadeLayers, scaleLayers, scaleValue } from '@/features/map/scale-layers';

test('scales the outputs of zoom expressions, not the zoom stops', () => {
  const radius = ['interpolate', ['exponential', 0.5], ['zoom'], 14, 6, 16, ['case', true, 5, 1.8]];
  expect(scaleValue(radius, 2)).toEqual([
    'interpolate',
    ['exponential', 0.5],
    ['zoom'],
    14,
    12,
    16,
    ['case', true, 10, 3.6],
  ]);
  expect(scaleValue(['step', ['zoom'], ['literal', [0, 1.2]], 16, [0, 2]], 0.5)).toEqual([
    'step',
    ['zoom'],
    ['literal', [0, 0.6]],
    16,
    [0, 1],
  ]);
  expect(scaleValue(['get', 'sz'], 2)).toEqual(['*', 2, ['get', 'sz']]);
});

test('sizes markers, photos and names separately', () => {
  const layers = [
    { id: 'markers-circle', type: 'circle', paint: { 'circle-radius': 6 } },
    { id: 'map-rounded-images-symbols', type: 'symbol', layout: { 'icon-size': 1 } },
    {
      id: 'markers-symbols',
      type: 'symbol',
      layout: { 'text-field': '{title}', 'text-offset': [0, 1.2] },
    },
  ];
  const [circle, photo, names] = scaleLayers(layers, { marker: 2, photo: 1.5, text: 2 });

  expect(circle.paint).toEqual({ 'circle-radius': 12 });
  expect(photo.layout).toEqual({ 'icon-size': 1.5 });
  // Names double in size and keep the same gap in pixels per marker size.
  expect(names.layout).toEqual({ 'text-field': '{title}', 'text-offset': [0, 1.2], 'text-size': 32 });
  expect(scaleLayers(layers, { marker: 1, photo: 1, text: 1 })).toEqual(layers);
});

test('fades every kind of layer, and writes full opacity to restore it', () => {
  const server = [
    { id: 'dot', type: 'circle', paint: { 'circle-radius': 6 } },
    { id: 'name', type: 'symbol', paint: { 'text-opacity': ['step', ['zoom'], 0, 12, 0.8] } },
  ];

  expect(fadeLayers(server, 0.5).map((layer) => layer.paint)).toEqual([
    { 'circle-radius': 6, 'circle-opacity': 0.5, 'circle-stroke-opacity': 0.5 },
    { 'icon-opacity': 0.5, 'text-opacity': ['step', ['zoom'], 0, 12, 0.4] },
  ]);
  expect(fadeLayers(server, 1)[0].paint).toMatchObject({ 'circle-opacity': 1 });
});
