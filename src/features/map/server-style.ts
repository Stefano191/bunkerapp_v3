/**
 * Turns the server's Mapbox style into one MapLibre can render, keeping the
 * app's own layers (markers, flags, area names, polygons, photo bubbles) as the
 * server defines them.
 */
import { convertFunction, latest } from '@maplibre/maplibre-gl-style-spec';
import type { StyleSpecification } from 'maplibre-gl';

type Json = Record<string, unknown>;

export type ServerStyle = {
  sources: Record<string, Json>;
  layers: Json[];
  sprite?: unknown;
  glyphs?: unknown;
  imports?: unknown;
  [key: string]: unknown;
};

/** Tile path placeholders in the server style and where they really live. */
const TILESETS: Record<string, string> = {
  'api/map/tilesets/updates': 'update_tiles/283',
  'api/map/tilesets/menus': 'menu_tiles/283',
  'api/map/tilesets/polygons': 'polygon_tiles/285',
};

export type StyleOptions = {
  apiUrl: string;
  /** Public Mapbox token for the basemaps. Without it an open basemap is used. */
  mapboxToken?: string;
  /** Open basemap the app's layers are placed on when Mapbox cannot be used. */
  fallback: StyleSpecification;
};

const MAPBOX = 'https://api.mapbox.com';
/** Root properties of newer Mapbox styles that MapLibre rejects. */
const MAPBOX_ONLY = [
  'camera',
  'color-theme',
  'fog',
  'imports',
  'lights',
  'models',
  'projection',
  'schema',
  'snow',
  'rain',
  'terrain',
  'featuresets',
];
export const OVERLAY_FONT = ['Noto Sans Bold'];

export const isOwnSource = (id: unknown) => typeof id === 'string' && id.startsWith('map-');

function ownSources(style: ServerStyle, apiUrl: string): Record<string, Json> {
  return Object.fromEntries(
    Object.entries(style.sources)
      .filter(([id]) => isOwnSource(id))
      .map(([id, source]) => {
        const tiles = (source.tiles as string[] | undefined)?.map((template) => {
          const match = Object.keys(TILESETS).find((prefix) => template.startsWith(prefix));
          return match
            ? `${apiUrl}/tilesets_service/${TILESETS[match]}${template.slice(match.length)}`
            : template;
        });
        return [id, tiles ? { ...source, tiles } : source];
      }),
  );
}

function mapboxSource(source: Json, token: string): Json {
  const tiles = source.tiles as string[] | undefined;
  // Google's terms do not allow using its tiles outside Google SDKs.
  if (tiles?.some((t) => /(^|\.)google\.com\//.test(t.replace(/^https?:\/\//, '')))) {
    return { type: 'raster', url: `${MAPBOX}/v4/mapbox.satellite.json?secure&access_token=${token}`, tileSize: 256 };
  }
  const url = source.url;
  if (typeof url === 'string' && url.startsWith('mapbox://')) {
    return { ...source, url: `${MAPBOX}/v4/${url.slice(9)}.json?secure&access_token=${token}` };
  }
  return source;
}

/** Camera expressions MapLibre lacks, evaluated as for a flat, centred map. */
function portableExpression(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  if (value.length === 1 && (value[0] === 'pitch' || value[0] === 'distance-from-center')) return 0;
  return value.map(portableExpression);
}

/**
 * React Native MapLibre only accepts expressions, so old-style `{stops}` and
 * `{type: 'identity'}` functions are converted with the style spec's converter.
 */
function modernValue(group: 'paint' | 'layout', type: unknown, key: string, value: unknown) {
  // MapLibre Native wants all four sides; a single number crashes it on Android.
  if (key === 'icon-padding' && typeof value === 'number') return [value, value, value, value];
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return portableExpression(value);
  }
  const spec = (latest as unknown as Record<string, Record<string, unknown>>)[`${group}_${type}`]?.[
    key
  ];
  return spec
    ? convertFunction(value, spec as Parameters<typeof convertFunction>[1])
    : (value as unknown);
}

/** Removes properties only Mapbox GL understands, which would fail validation. */
function portableLayer(layer: Json): Json | null {
  if (['sky', 'model', 'clip', 'slot'].includes(layer.type as string)) return null;
  const { slot: _slot, ...rest } = layer;
  if (rest.filter) rest.filter = portableExpression(rest.filter);
  for (const group of ['paint', 'layout'] as const) {
    const values = rest[group] as Json | undefined;
    if (values) {
      rest[group] = Object.fromEntries(
        Object.entries(values)
          .filter(([key]) => !/emissive|occlusion|-use-theme|z-offset|elevation|cutoff/.test(key))
          .map(([key, value]) => [key, modernValue(group, rest.type, key, value)]),
      );
    }
  }
  return rest;
}

export type BuiltStyle = {
  /** The basemap, without the app's own layers. */
  base: StyleSpecification;
  /** The app's own tile sources and layers, drawn on top so they can be filtered live. */
  overlays: { sources: Record<string, Json>; layers: Json[] };
};

export function buildServerStyle(style: ServerStyle, options: StyleOptions): BuiltStyle {
  const { apiUrl, mapboxToken, fallback } = options;
  // Styles built on Mapbox "imports" cannot be drawn by MapLibre.
  const useMapbox = Boolean(mapboxToken) && !style.imports;

  const layers = style.layers
    .filter((layer) => isOwnSource(layer.source))
    .map((layer) => {
      let next = layer;
      const layout = layer.layout as Json | undefined;
      // The open basemap's glyph server only has its own fonts.
      if (!useMapbox && layout?.['text-font']) {
        next = { ...next, layout: { ...layout, 'text-font': OVERLAY_FONT } };
      }
      // Builder flags: the web app sets this at runtime.
      if (next.id === 'markers-symbols-flags') {
        next = { ...next, layout: { ...(next.layout as Json), 'icon-image': ['get', 'icon'] } };
      }
      return portableLayer(next);
    })
    .filter((layer): layer is Json => layer !== null);
  const overlays = { sources: ownSources(style, apiUrl), layers };

  if (!useMapbox) return { base: fallback, overlays };

  const token = mapboxToken!;
  const sources = Object.fromEntries(
    Object.entries(style.sources)
      .filter(([id]) => !isOwnSource(id))
      .map(([id, source]) => [id, mapboxSource(source, token)]),
  );
  const root = Object.fromEntries(
    Object.entries(style).filter(([key]) => !MAPBOX_ONLY.includes(key)),
  );
  const sprite = typeof style.sprite === 'string' ? style.sprite : '';
  const spriteMatch = sprite.match(/^mapbox:\/\/sprites\/([^/]+)\/([^/]+)/);

  return {
    overlays,
    base: {
      ...root,
      version: 8,
      sources,
      layers: style.layers
        .filter((layer) => !isOwnSource(layer.source))
        .map(portableLayer)
        .filter(Boolean),
      ...(spriteMatch && {
        sprite: `${MAPBOX}/styles/v1/${spriteMatch[1]}/${spriteMatch[2]}/sprite?access_token=${token}`,
      }),
      glyphs: `${MAPBOX}/fonts/v1/mapbox/{fontstack}/{range}.pbf?access_token=${token}`,
    } as StyleSpecification,
  };
}
