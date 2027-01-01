import { Popup, type Map as MapLibreMap, type MapLayerMouseEvent } from 'maplibre-gl';

/** Below this zoom markers are too dense for hover feedback to mean anything. */
const HOVER_MIN_ZOOM = 11;

/** Marker layers and the paint properties the old app faded on hover. */
const FADED = [
  ['markers-circle', 'circle-opacity'],
  ['markers-circle', 'circle-stroke-opacity'],
  ['markers-symbols', 'text-opacity'],
  ['markers-symbols-flags', 'icon-opacity'],
  ['map-rounded-images-symbols', 'icon-opacity'],
] as const;

/**
 * Pointer cursor on clickable features; over a place, its marker fades and its
 * name appears beside it.
 */
export function attachHover(
  map: MapLibreMap,
  layers: string[],
  /** False while another tool, such as measuring, owns the cursor. */
  enabled: () => boolean,
) {
  const tooltip = new Popup({ closeButton: false, closeOnClick: false, offset: 16 });
  const originals = new Map<string, unknown>();
  let hovered: number | null = null;

  const fade = (id: number | null) => {
    if (id === hovered) return;
    hovered = id;
    for (const [layer, property] of FADED) {
      if (!map.getLayer(layer)) continue;
      const key = `${layer}.${property}`;
      if (id === null) {
        if (originals.has(key)) {
          map.setPaintProperty(layer, property, originals.get(key) as number);
        }
        continue;
      }
      if (!originals.has(key)) originals.set(key, map.getPaintProperty(layer, property));
      const base = originals.get(key) ?? 1;
      // Zoom-dependent values cannot be nested in another expression.
      if (typeof base !== 'number') continue;
      map.setPaintProperty(layer, property, ['match', ['get', 'id'], id, base * 0.5, base]);
    }
  };

  const leave = () => {
    fade(null);
    tooltip.remove();
    if (enabled()) map.getCanvas().style.cursor = '';
  };

  const move = (event: MapLayerMouseEvent) => {
    if (!enabled()) return;
    map.getCanvas().style.cursor = 'pointer';
    const feature = event.features?.[0];
    const id = feature?.properties.id;
    if (map.getZoom() < HOVER_MIN_ZOOM || typeof id !== 'number') return;
    fade(id);
    const title = feature!.properties.title;
    if (feature!.geometry.type === 'Point' && title) {
      tooltip
        .setLngLat(feature!.geometry.coordinates as [number, number])
        .setText(String(title))
        .addTo(map);
    }
  };

  for (const id of layers) {
    map.on('mousemove', id, move);
    map.on('mouseleave', id, leave);
  }
  // A new style brings new layers with their own paint values.
  map.on('style.load', () => {
    originals.clear();
    hovered = null;
    tooltip.remove();
  });
}
