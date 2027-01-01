/**
 * Makes the markers, round photos and names of the server's map style larger or
 * smaller, by rewriting the values in its layers.
 */
export type Sizes = { marker: number; photo: number; text: number };

type Layer = Record<string, unknown>;
type Values = Record<string, unknown> | undefined;

const isNumberList = (value: unknown[]) => value.every((v) => typeof v === 'number');

/**
 * Multiplies a style value. Zoom-dependent expressions keep their shape, as MapLibre
 * only accepts zoom at the top: their outputs are multiplied instead.
 */
export function scaleValue(value: unknown, factor: number): unknown {
  if (factor === 1) return value;
  if (typeof value === 'number') return value * factor;
  if (Array.isArray(value)) {
    if (isNumberList(value)) return value.map((v) => (v as number) * factor);
    const [operator] = value;
    const outputs = (isOutput: (index: number) => boolean) =>
      value.map((part, i) => (isOutput(i) ? scaleValue(part, factor) : part));
    const last = value.length - 1;
    if (typeof operator === 'string' && operator.startsWith('interpolate')) {
      return outputs((i) => i >= 4 && i % 2 === 0);
    }
    if (operator === 'step') return outputs((i) => i >= 2 && i % 2 === 0);
    if (operator === 'case') return outputs((i) => i === last || (i >= 2 && i % 2 === 0));
    if (operator === 'match') return outputs((i) => i === last || (i >= 3 && i % 2 === 1));
    if (operator === 'literal') return ['literal', scaleValue(value[1], factor)];
    return ['*', factor, value];
  }
  if (value && typeof value === 'object' && 'stops' in value) {
    const { stops } = value as { stops: [number, unknown][] };
    return { ...value, stops: stops.map(([at, v]) => [at, scaleValue(v, factor)]) };
  }
  return value;
}

function scaleProperties(values: Values, factors: Record<string, number>, defaults: Values = {}) {
  const result = { ...values };
  for (const [key, factor] of Object.entries(factors)) {
    const value = result[key] ?? defaults[key];
    if (factor !== 1 && value !== undefined) result[key] = scaleValue(value, factor);
  }
  return result;
}

const OPACITIES: Record<string, string[]> = {
  circle: ['circle-opacity', 'circle-stroke-opacity'],
  symbol: ['icon-opacity', 'text-opacity'],
  fill: ['fill-opacity'],
  line: ['line-opacity'],
};

/** Makes every layer see-through by `opacity`, to let what is over them stand out. */
export function fadeLayers(layers: readonly Layer[], opacity: number): Layer[] {
  return layers.map((layer) => {
    const paint = { ...(layer.paint as Values) };
    // Written even when solid, as the phone map keeps a value that is left out.
    for (const key of OPACITIES[layer.type as string] ?? []) {
      paint[key] = scaleValue(paint[key] ?? 1, opacity);
    }
    return { ...layer, paint };
  });
}

export function scaleLayers(layers: readonly Layer[], { marker, photo, text }: Sizes): Layer[] {
  if (marker === 1 && photo === 1 && text === 1) return [...layers];
  return layers.map((layer) => {
    const paint = layer.paint as Values;
    const layout = layer.layout as Values;
    if (layer.type === 'circle') {
      return {
        ...layer,
        paint: scaleProperties(paint, { 'circle-radius': marker, 'circle-stroke-width': marker }),
      };
    }
    if (layer.type !== 'symbol') return layer;
    const pictures = layer.id === 'map-rounded-images-symbols' ? photo : marker;
    return {
      ...layer,
      layout: scaleProperties(
        layout,
        {
          'icon-size': pictures,
          'text-size': text,
          // Offsets are in text heights; this keeps names just below their marker.
          ...(layer.id === 'markers-symbols' && { 'text-offset': marker / text }),
        },
        layout?.['text-field'] !== undefined ? { 'text-size': 16 } : {},
      ),
    };
  });
}
