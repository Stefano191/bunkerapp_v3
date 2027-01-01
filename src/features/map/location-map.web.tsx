import 'maplibre-gl/dist/maplibre-gl.css';

import {
  Map as MapLibreMap,
  setWorkerUrl,
  type FilterSpecification,
  type GeoJSONSource,
  type LayerSpecification,
  type MapMouseEvent,
  type SourceSpecification,
} from 'maplibre-gl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { flagSource, flagUri } from '@/components/flag';

import { DRAWING_SOURCE, drawingData, drawingLayers } from './drawing';
import { measureCollection, singlePoint } from './geojson';
import { createHandles } from './handles.web';
import { attachHover } from './hover.web';
import { IN_VIEW_MIN_ZOOM, toInView, viewSignature } from './in-view';
import {
  INITIAL_VIEW,
  measureLayers,
  selectedLayersFor,
  SOURCE,
  userLayers,
} from './layers';
import type { LocationMapProps, PhotoBubble } from './map-contract';
import { showAerial, showRelief, tiltMap, turnLight } from './overlays.web';
import { pickPoint, type Size } from './pick-area';
import { FloatingPin } from './pin-shape';
import { cameraPitch, reliefView } from './relief';
import {
  FILTERED_SOURCES,
  PHOTO_IMAGE_LIMIT,
  PHOTO_SOURCE,
  photoCollection,
  photoImageName,
  PICK_MIN_ZOOM,
  SERVER_INTERACTIVE,
} from './server-layers';

// Copied into public/ by scripts/copy-maplibre-worker.js. Found relative to the folder
// the app is served from.
setWorkerUrl(new URL('maplibre-gl-worker.mjs', document.baseURI).href);

/** Extra pixels around a click, so small dots are easy to hit. */
const HIT_SLOP = 8;

type GeoData = Parameters<GeoJSONSource['setData']>[0];

export function LocationMap(props: LocationMapProps) {
  const { t } = useTranslation();
  const { mapStyle, content, selected, selectedColor, userPosition, measure, camera } = props;
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const selectedData = useMemo(
    () => singlePoint(selected, selectedColor ? { color: selectedColor } : undefined),
    [selected, selectedColor],
  );
  const userData = useMemo(() => singlePoint(userPosition), [userPosition]);
  const measureData = useMemo(() => measureCollection(measure), [measure]);
  const { drawing, handles } = props;
  const markers = useRef<ReturnType<typeof createHandles>>(null);
  const [size, setSize] = useState<Size | null>(null);

  // Event handlers are registered once, so they read the latest values from a ref.
  const latest = useRef({ ...props, selectedData, userData, measureData });
  useEffect(() => {
    latest.current = { ...props, selectedData, userData, measureData };
  });
  const appliedStyle = useRef(mapStyle);
  const lastView = useRef('');
  const measuring = Boolean(props.onMeasurePoint);

  useEffect(() => {
    const initial = latest.current;
    let instance: MapLibreMap;
    try {
      instance = new MapLibreMap({
        container: container.current!,
        style: initial.mapStyle,
        center: INITIAL_VIEW.center,
        zoom: INITIAL_VIEW.zoom,
        // No credits on the map for now; the data and photo licences require them.
        attributionControl: false,
        // The session token is added only to the location tile requests.
        transformRequest: (url) => {
          const { authPrefix, headers } = latest.current.content;
          return url.startsWith(authPrefix) ? { url, headers } : { url };
        },
      });
    } catch {
      // Most commonly: WebGL is unavailable.
      initial.onStatusChange('error');
      return;
    }
    appliedStyle.current = initial.mapStyle;

    let loaded = false;
    // Errors after the first load are individual tile failures, not a broken map.
    instance.on('error', () => {
      if (!loaded) latest.current.onStatusChange('error');
    });

    // Country flags are loaded when a marker first needs one.
    instance.on('styleimagemissing', async ({ id }: { id: string }) => {
      const source = flagSource(id);
      if (source === undefined) return;
      try {
        const image = await instance.loadImage(flagUri(source));
        if (instance.style && !instance.hasImage(id)) instance.addImage(id, image.data);
      } catch {
        // A missing flag only leaves the plain marker.
      }
    });

    // Fires again after every style change, which discards custom sources and layers.
    instance.on('style.load', () => {
      const current = latest.current;
      instance.addSource(SOURCE.user, { type: 'geojson', data: current.userData });
      instance.addSource(SOURCE.selected, { type: 'geojson', data: current.selectedData });
      instance.addSource(SOURCE.measure, { type: 'geojson', data: current.measureData });
      instance.addSource(DRAWING_SOURCE, { type: 'geojson', data: drawingData(current.drawing) });

      const { sources, layers, filter } = current.content;
      for (const [id, source] of Object.entries(sources)) {
        instance.addSource(id, source as SourceSpecification);
      }
      for (const layer of layers) instance.addLayer(layer as LayerSpecification);
      for (const overlay of current.overlays ?? []) {
        instance.addSource(overlay.id, { type: 'geojson', data: overlay.data as GeoData });
        for (const layer of overlay.layers) {
          instance.addLayer(layer as LayerSpecification, layers[0]?.id as string | undefined);
        }
      }
      applyFilter(instance, layers, filter);
      showPhotos(instance, () => latest.current.content.photos);
      for (const layer of [
        ...userLayers,
        ...selectedLayersFor(current.markerScale),
        ...measureLayers,
        ...drawingLayers(current.drawing),
      ]) {
        instance.addLayer(layer);
      }
      showRelief(instance, current.relief, layers);
      showAerial(instance, current.aerial, layers);
      if (reliefView.get().tilted) tiltMap(instance, true, layers);
    });

    instance.on('load', () => {
      loaded = true;
      attachHover(instance, SERVER_INTERACTIVE, () => !latest.current.onMeasurePoint);
      setMap(instance);
      latest.current.onStatusChange('ready');
    });

    // The list and photos follow as soon as movement stops, and again once all tiles are drawn.
    const reportView = () => {
      if (!latest.current.onViewChange || !instance.getLayer('markers-circle')) return;
      const { lat, lng } = instance.getCenter();
      const center = { latitude: lat, longitude: lng };
      const zoom = instance.getZoom();
      const features =
        zoom >= IN_VIEW_MIN_ZOOM
          ? toInView(instance.queryRenderedFeatures({ layers: ['markers-circle'] }), center)
          : [];
      const view = { center, zoom, features };
      const signature = viewSignature(view);
      if (signature !== lastView.current) {
        lastView.current = signature;
        latest.current.onViewChange?.(view);
      }
    };
    instance.on('moveend', reportView);
    instance.on('idle', reportView);
    // Only moves made by hand carry the event that caused them.
    instance.on('movestart', (event) => {
      if ('originalEvent' in event && event.originalEvent) latest.current.onPan?.();
    });

    instance.on('click', (event: MapMouseEvent) => {
      if (!loaded) return;
      const { onMeasurePoint, onSelect, onChoose } = latest.current;
      if (onMeasurePoint) {
        onMeasurePoint({ latitude: event.lngLat.lat, longitude: event.lngLat.lng });
        return;
      }
      const { x, y } = event.point;
      const features = instance.queryRenderedFeatures(
        [
          [x - HIT_SLOP, y - HIT_SLOP],
          [x + HIT_SLOP, y + HIT_SLOP],
        ],
        { layers: SERVER_INTERACTIVE.filter((id) => instance.getLayer(id)) },
      );
      const [feature] = features;
      if (!feature) {
        onSelect(null);
        return;
      }
      if (instance.getZoom() < PICK_MIN_ZOOM) {
        instance.easeTo({ center: event.lngLat, zoom: instance.getZoom() + 2 });
        return;
      }
      const choices = toInView(features, {
        latitude: event.lngLat.lat,
        longitude: event.lngLat.lng,
      });
      if (choices.length > 1) {
        onChoose(choices);
        return;
      }
      const id = feature.properties.id ?? feature.id;
      if (id !== undefined) {
        onSelect(
          String(id),
          choices.find((choice) => String(choice.id) === String(id)),
        );
      }
    });

    // The container changes size when panels open or close.
    const observer = new ResizeObserver(() => {
      instance.resize();
      const { clientWidth: width, clientHeight: height } = container.current!;
      setSize({ width, height });
    });
    observer.observe(container.current!);

    return () => {
      observer.disconnect();
      instance.remove();
      setMap(null);
    };
  }, []);

  useEffect(() => {
    if (!map || appliedStyle.current === mapStyle) return;
    appliedStyle.current = mapStyle;
    map.setStyle(mapStyle, { diff: false });
  }, [map, mapStyle]);

  const aerialKey = props.aerial?.key;
  const relief = JSON.stringify(props.relief);
  useEffect(() => {
    // The user source marks a style that is ready; `style.load` covers the rest.
    if (!map?.getSource(SOURCE.user)) return;
    const { relief: current, content: places } = latest.current;
    showRelief(map, current, places.layers);
  }, [map, relief]);
  useEffect(() => {
    if (!map?.getSource(SOURCE.user)) return;
    const { aerial, content: places } = latest.current;
    showAerial(map, aerial, places.layers);
  }, [map, aerialKey]);
  // The light and tilt change many times a second, so they bypass React.
  useEffect(() => {
    if (!map) return;
    let tilted = false;
    const apply = () => {
      const view = reliefView.get();
      turnLight(map, view.direction);
      if (view.tilted !== tilted) {
        tilted = view.tilted;
        tiltMap(map, tilted, latest.current.content.layers);
      }
    };
    apply();
    return reliefView.subscribe(apply);
  }, [map]);
  const { layers, photos } = content;
  const filter = JSON.stringify(content.filter);
  useEffect(() => {
    if (map) applyFilter(map, layers, JSON.parse(filter));
  }, [map, layers, filter]);
  useEffect(() => {
    if (map) showPhotos(map, () => latest.current.content.photos);
  }, [map, photos]);
  useEffect(() => {
    map?.getSource<GeoJSONSource>(SOURCE.selected)?.setData(selectedData);
  }, [map, selectedData]);
  const { markerScale } = props;
  useEffect(() => {
    for (const layer of selectedLayersFor(markerScale)) {
      if (map?.getLayer(layer.id)) {
        map.setPaintProperty(layer.id, 'circle-radius', layer.paint!['circle-radius']);
      }
    }
  }, [map, markerScale]);
  useEffect(() => {
    map?.getSource<GeoJSONSource>(SOURCE.user)?.setData(userData);
  }, [map, userData]);
  useEffect(() => {
    map?.getSource<GeoJSONSource>(SOURCE.measure)?.setData(measureData);
  }, [map, measureData]);
  useEffect(() => {
    map?.getSource<GeoJSONSource>(DRAWING_SOURCE)?.setData(drawingData(drawing));
    for (const layer of drawingLayers(drawing)) {
      if (!map?.getLayer(layer.id)) continue;
      // Only the width and colour follow the choices made while drawing.
      if (layer.type === 'fill') {
        map.setPaintProperty(layer.id, 'fill-color', layer.paint!['fill-color']);
      } else if (layer.type === 'line') {
        for (const name of ['line-width', 'line-gap-width', 'line-color'] as const) {
          const value = layer.paint![name];
          if (value !== undefined) map.setPaintProperty(layer.id, name, value);
        }
      }
    }
  }, [map, drawing]);
  useEffect(() => {
    if (!map) return;
    markers.current ??= createHandles(map, (...args) => latest.current.onHandle(...args));
    markers.current.show(handles);
  }, [map, handles]);
  // Removing the map takes its markers with it.
  useEffect(
    () => () => {
      markers.current = null;
    },
    [map],
  );
  useEffect(() => {
    if (!map) return;
    map.getCanvas().style.cursor = measuring ? 'crosshair' : '';
    // Points placed quickly after each other must not zoom the map.
    if (measuring) map.doubleClickZoom.disable();
    else map.doubleClickZoom.enable();
  }, [map, measuring]);
  // MapLibre names its canvas once, in English, so it is renamed with the language.
  useEffect(() => {
    map?.getCanvas().setAttribute('aria-label', t('app.map.label'));
  }, [map, t]);
  const { overlays } = props;
  useEffect(() => {
    for (const overlay of overlays ?? []) {
      map?.getSource<GeoJSONSource>(overlay.id)?.setData(overlay.data as GeoData);
    }
  }, [map, overlays]);
  useEffect(() => {
    if (!camera || !map) return;
    const { coordinates, zoom, zoomBy, padding, bearing, duration } = camera;
    const pitch = camera.pitch ?? cameraPitch();
    map.easeTo({
      ...(coordinates && { center: [coordinates.longitude, coordinates.latitude] }),
      zoom: zoomBy ? map.getZoom() + zoomBy : (zoom ?? map.getZoom()),
      ...(padding && { padding }),
      // Moving the camera would otherwise cut a change of angle short.
      ...(pitch !== undefined && { pitch }),
      ...(bearing !== undefined && { bearing }),
      duration: duration ?? (zoomBy ? 300 : 700),
      ...(duration && { easing: (t: number) => t }),
    });
  }, [map, camera]);
  // Also tells the position picker where it starts.
  const picking = Boolean(props.pick);
  useEffect(() => {
    if (!map || !picking) return;
    const report = () => reportPick(map, latest.current.pick);
    map.on('moveend', report);
    return () => {
      map.off('moveend', report);
    };
  }, [map, picking]);
  const pickChange = props.pick && JSON.stringify([props.pick.covered, props.pick.pin]);
  useEffect(() => {
    if (!map || !pickChange) return;
    // Waits a moment for the rest of the layout; a moving map reports once it stops.
    const timer = setTimeout(() => {
      if (!map.isMoving()) reportPick(map, latest.current.pick);
    }, 150);
    return () => clearTimeout(timer);
  }, [map, pickChange]);

  const covered = props.pick?.floating ? props.pick.covered : null;
  return (
    <>
      <div
        ref={container}
        aria-label={t('app.map.label')}
        style={{ position: 'absolute', inset: 0 }}
      />
      {covered && size && <FloatingPin at={pickPoint(size, covered)} />}
    </>
  );
}

function reportPick(map: MapLibreMap, pick: LocationMapProps['pick']) {
  if (!pick?.covered) return;
  const { clientWidth: width, clientHeight: height } = map.getContainer();
  const size = { width, height };
  const { lat, lng } = map.unproject(pickPoint(size, pick.covered));
  const at = pick.pin && map.project([pick.pin.longitude, pick.pin.latitude]);
  pick.onView({
    size,
    covered: pick.covered,
    zoom: map.getZoom(),
    under: { latitude: lat, longitude: lng },
    pin: pick.pin,
    pinAt: at ? [at.x, at.y] : null,
  });
}

function applyFilter(
  map: MapLibreMap,
  layers: Record<string, unknown>[],
  filter: unknown[] | null,
) {
  for (const layer of layers) {
    const id = layer.id as string;
    if (!map.getLayer(id)) continue;
    if (FILTERED_SOURCES.includes(layer.source as string)) {
      map.setFilter(id, filter as FilterSpecification | null);
    }
    const { visibility } = (layer.layout ?? {}) as { visibility?: 'visible' | 'none' };
    map.setLayoutProperty(id, 'visibility', visibility ?? 'visible');
    const paint = (layer.paint ?? {}) as Record<string, unknown>;
    const layout = (layer.layout ?? {}) as Record<string, unknown>;
    if (paint['text-color'] !== undefined) {
      map.setPaintProperty(id, 'text-color', paint['text-color'] as string);
    }
    // Sizes follow the settings; leaving one out restores its default.
    if (layer.type === 'circle') {
      map.setPaintProperty(id, 'circle-radius', paint['circle-radius'] as number);
      map.setPaintProperty(id, 'circle-stroke-width', paint['circle-stroke-width'] as number);
    } else if (layer.type === 'symbol') {
      for (const key of ['icon-size', 'text-size', 'text-offset'] as const) {
        map.setLayoutProperty(id, key, layout[key] as number);
      }
    }
  }
}

const photoStates = new WeakMap<
  MapLibreMap,
  { loading: Set<string>; added: Set<string>; frame: number }
>();

/**
 * Draws each photo as soon as it has loaded, and frees those of places long out of view.
 * `wanted` returns the photos of the places currently shown.
 */
function showPhotos(map: MapLibreMap, wanted: () => readonly PhotoBubble[]) {
  // A removed map has no style; photos may still be loading when that happens.
  if (!map.style) return;
  let found = photoStates.get(map);
  if (!found) photoStates.set(map, (found = { loading: new Set(), added: new Set(), frame: 0 }));
  const state = found;
  const draw = () => {
    state.frame = 0;
    if (!map.style) return;
    const loaded = wanted().filter((photo) => map.hasImage(photoImageName(photo.id)));
    map.getSource<GeoJSONSource>(PHOTO_SOURCE)?.setData(photoCollection(loaded));
  };
  draw();

  const photos = wanted();
  // Tracked here, as the map cannot list its images while a style is loading.
  if (state.added.size > PHOTO_IMAGE_LIMIT) {
    const keep = new Set(photos.map((photo) => photoImageName(photo.id)));
    for (const name of state.added) {
      if (keep.has(name)) continue;
      state.added.delete(name);
      if (map.hasImage(name)) map.removeImage(name);
    }
  }

  for (const photo of photos) {
    const name = photoImageName(photo.id);
    if (map.hasImage(name) || state.loading.has(name)) continue;
    state.loading.add(name);
    map
      .loadImage(photo.url)
      .then((image) => {
        if (!map.style || map.hasImage(name)) return;
        map.addImage(name, image.data);
        state.added.add(name);
        // One redraw per frame, however many arrive together.
        state.frame ||= requestAnimationFrame(draw);
      })
      // The marker itself remains visible without its photo.
      .catch(() => undefined)
      .finally(() => state.loading.delete(name));
  }
}
