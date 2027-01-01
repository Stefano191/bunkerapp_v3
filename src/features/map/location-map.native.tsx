import {
  Camera,
  GeoJSONSource,
  Layer,
  Map,
  type CameraRef,
  type LayerProps,
  type MapRef,
  type PressEvent,
  type PressEventWithFeatures,
} from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { StyleSheet, View, type NativeSyntheticEvent } from 'react-native';

import { buildingsLayer, TILT_DEGREES } from './buildings';
import { DRAWING_SOURCE, drawingData, drawingLayers, isOnPin } from './drawing';
import { measureCollection, singlePoint } from './geojson';
import { DrawingHandles } from './handles.native';
import { IN_VIEW_MIN_ZOOM, toInView, viewSignature } from './in-view';
import {
  INITIAL_VIEW,
  measureLayers,
  selectedLayersFor,
  SOURCE,
  userLayers,
} from './layers';
import type { InViewFeature, LocationMapProps } from './map-contract';
import { AerialLayers, ReliefLayers, reliefStart } from './overlays.native';
import { pickPoint, type Size } from './pick-area';
import { FloatingPin } from './pin-shape';
import { PlaceLayers } from './place-layers.native';
import { cameraPitch, useTilted } from './relief';
import { PICK_MIN_ZOOM, SERVER_INTERACTIVE } from './server-layers';

/** The least time between two looks at which places are visible. */
const REPORT_MS = 1000;

/** Extra points around a tap, so small markers are easy to hit. */
const HIT_SLOP = 14;

const styleIds = new WeakMap<object, number>();
let lastStyleId = 0;

type GeoData = ComponentProps<typeof GeoJSONSource>['data'];

/**
 * Changing the style of a live native map drops its custom sources and layers,
 * so each style gets a fresh map view.
 */
function styleKey(style: LocationMapProps['mapStyle']): string {
  if (typeof style === 'string') return style;
  let id = styleIds.get(style);
  if (id === undefined) {
    id = ++lastStyleId;
    styleIds.set(style, id);
  }
  return `style-${id}`;
}

// The specs are identical JSON, but the two MapLibre packages type them with
// different style-spec versions.
function renderLayers(layers: readonly object[]) {
  return (layers as (LayerProps & { id: string })[]).map((layer) => (
    <Layer key={layer.id} {...layer} />
  ));
}

export function LocationMap({
  mapStyle,
  content,
  aerial,
  relief,
  markerScale,
  selected,
  selectedColor,
  userPosition,
  measure,
  drawing,
  handles,
  onHandle,
  camera,
  onSelect,
  onChoose,
  onMeasurePoint,
  onViewChange,
  pick,
  onPan,
  overlays,
  onStatusChange,
}: LocationMapProps) {
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const lastView = useRef('');
  const [size, setSize] = useState<Size | null>(null);
  // Counts the times the map came to rest, which is when the pick point is looked at.
  const [rests, setRests] = useState(0);
  const latestPick = useRef(pick);
  useEffect(() => {
    latestPick.current = pick;
  });
  const pickChange = pick && JSON.stringify([pick.covered, pick.pin]);
  useEffect(() => {
    if (!pickChange || !size) return;
    // Waits a moment for the rest of the layout.
    const timer = setTimeout(async () => {
      const map = mapRef.current;
      const wanted = latestPick.current;
      if (!map || !wanted?.covered) return;
      try {
        const { covered, pin } = wanted;
        const [[longitude, latitude], zoom, pinAt] = await Promise.all([
          map.unproject(pickPoint(size, covered)),
          map.getZoom(),
          pin ? map.project([pin.longitude, pin.latitude]) : null,
        ]);
        // Before the camera is applied the native map reports its blank default.
        if (zoom === 0) return;
        wanted.onView({ size, covered, zoom, under: { latitude, longitude }, pin, pinAt });
      } catch {
        // The map can be torn down while a query is in flight.
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [pickChange, size, rests]);
  // Where a (re)built map view starts: a position asked for before it existed, or
  // wherever the previous one was.
  const [resume, setResume] = useState<{ center: [number, number]; zoom: number }>(() =>
    camera?.coordinates
      ? {
          center: [camera.coordinates.longitude, camera.coordinates.latitude],
          zoom: camera.zoom ?? INITIAL_VIEW.zoom,
        }
      : INITIAL_VIEW,
  );
  const selectedData = useMemo(
    () => singlePoint(selected, selectedColor ? { color: selectedColor } : undefined),
    [selected, selectedColor],
  );
  const userData = useMemo(() => singlePoint(userPosition), [userPosition]);
  const measureData = useMemo(() => measureCollection(measure), [measure]);
  const tilted = useTilted();
  const pitched = useRef(tilted);
  useEffect(() => {
    if (pitched.current === tilted) return;
    pitched.current = tilted;
    // Without a centre the camera only leans; later moves keep the angle.
    cameraRef.current?.easeTo({
      pitch: tilted ? TILT_DEGREES : 0,
      duration: 800,
    } as Parameters<CameraRef['easeTo']>[0]);
  }, [tilted]);
  const buildings = useMemo(
    () => (typeof mapStyle === 'string' ? null : buildingsLayer(mapStyle.layers)),
    [mapStyle],
  );
  // Beneath the basemap's labels, or else beneath the first layer of our own.
  const labelsId =
    (typeof mapStyle === 'string'
      ? undefined
      : mapStyle.layers.find((layer) => layer.type === 'symbol')?.id) ??
    (content.layers[0]?.id as string | undefined) ??
    userLayers[0].id;

  useEffect(() => {
    if (!camera) return;
    const { coordinates, zoom, zoomBy, padding } = camera;
    if (zoomBy) {
      mapRef.current
        ?.getZoom()
        .then((current) => cameraRef.current?.zoomTo(current + zoomBy, { duration: 300 }))
        .catch(() => undefined);
      return;
    }
    const pitch = camera.pitch ?? cameraPitch();
    cameraRef.current?.easeTo({
      ...(coordinates && { center: [coordinates.longitude, coordinates.latitude] }),
      zoom,
      ...(padding && { padding }),
      // Moving the camera would otherwise cut a change of angle short.
      ...(pitch !== undefined && { pitch }),
      ...(camera.bearing !== undefined && { bearing: camera.bearing }),
      duration: camera.duration ?? 700,
      ...(camera.duration && { easing: 'linear' }),
    } as Parameters<CameraRef['easeTo']>[0]);
  }, [camera]);

  // Asking which places are visible holds up the main thread until the map has drawn,
  // which takes long in 3D or with a moving light, so it is not done for every redraw.
  const cooldown = useRef<ReturnType<typeof setTimeout>>(undefined);
  const reportAgain = useRef(false);
  function scheduleReport() {
    if (cooldown.current) {
      reportAgain.current = true;
      return;
    }
    reportView();
    cooldown.current = setTimeout(() => {
      cooldown.current = undefined;
      if (!reportAgain.current) return;
      reportAgain.current = false;
      scheduleReport();
    }, REPORT_MS);
  }
  useEffect(() => () => clearTimeout(cooldown.current), []);

  async function reportView() {
    const map = mapRef.current;
    if (!map || !onViewChange) return;
    try {
      const [[longitude, latitude], zoom] = await Promise.all([map.getCenter(), map.getZoom()]);
      // Before the camera is applied the native map reports its blank default.
      if (longitude === 0 && latitude === 0) return;
      setResume((current) =>
        current.zoom === zoom && current.center[0] === longitude && current.center[1] === latitude
          ? current
          : { center: [longitude, latitude], zoom },
      );
      const center = { latitude, longitude };
      const features =
        zoom >= IN_VIEW_MIN_ZOOM
          ? toInView(await map.queryRenderedFeatures({ layers: ['markers-circle'] }), center)
          : [];
      const view = { center, zoom, features };
      const signature = viewSignature(view);
      if (signature !== lastView.current) {
        lastView.current = signature;
        onViewChange(view);
      }
    } catch {
      // The map can be torn down while a query is in flight.
    }
  }

  async function handleMapPress(event: NativeSyntheticEvent<PressEvent | PressEventWithFeatures>) {
    const [longitude, latitude] = event.nativeEvent.lngLat;
    const [x, y] = event.nativeEvent.point;
    if (onMeasurePoint) {
      // Android passes a press on the pin on to the map, where it must not move it.
      const pin = handles.find((handle) => handle.kind === 'pin')?.coordinates;
      const tip = pin && (await mapRef.current?.project([pin.longitude, pin.latitude]));
      if (tip && isOnPin([x, y], tip)) return;
      onMeasurePoint({ latitude, longitude });
      return;
    }
    const features =
      (await mapRef.current?.queryRenderedFeatures(
        [
          [x - HIT_SLOP, y - HIT_SLOP],
          [x + HIT_SLOP, y + HIT_SLOP],
        ],
        { layers: SERVER_INTERACTIVE },
      )) ?? [];
    const [feature] = features;
    let choices: InViewFeature[] = [];
    if (feature) {
      const zoom = (await mapRef.current?.getZoom()) ?? PICK_MIN_ZOOM;
      if (zoom < PICK_MIN_ZOOM) {
        cameraRef.current?.easeTo({ center: [longitude, latitude], zoom: zoom + 2, duration: 500 });
        return;
      }
      choices = toInView(features, { latitude, longitude });
      if (choices.length > 1) {
        onChoose(choices);
        return;
      }
    }
    const id = feature?.properties?.id ?? feature?.id;
    onSelect(
      id === undefined ? null : String(id),
      choices.find((choice) => String(choice.id) === String(id)),
    );
  }

  return (
    <>
      <Map
        key={styleKey(mapStyle)}
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        // Same style-spec JSON; only the TypeScript package versions differ.
        mapStyle={mapStyle as ComponentProps<typeof Map>['mapStyle']}
        // No credits on the map for now; the data and photo licences require them.
        attribution={false}
        logo={false}
        onPress={handleMapPress}
        onRegionWillChange={
          onPan &&
          ((event) => {
            if (event.nativeEvent.userInteraction) onPan();
          })
        }
        onRegionDidChange={() => {
          if (pick) setRests((count) => count + 1);
          scheduleReport();
        }}
        onDidFinishRenderingMapFully={scheduleReport}
        onDidFinishLoadingMap={() => {
          setRests((count) => count + 1);
          onStatusChange('ready');
        }}
        onDidFailLoadingMap={() => onStatusChange('error')}>
        <Camera
          ref={cameraRef}
          initialViewState={{ ...resume, pitch: tilted ? TILT_DEGREES : 0 }}
        />
        <AerialLayers aerial={aerial} beforeId={relief ? reliefStart(relief) : labelsId} />
        {relief && <ReliefLayers relief={relief} beforeId={labelsId} />}
        {tilted && buildings && (
          // Above the basemap, and so above photos added later, but below the places.
          <Layer
            {...(buildings as unknown as LayerProps & { id: string })}
            beforeId={(content.layers[0]?.id as string | undefined) ?? userLayers[0].id}
          />
        )}
        <PlaceLayers content={content} />
        {/* Added after the places so that they can be put beneath them. */}
        {overlays?.map((overlay) => (
          <GeoJSONSource key={overlay.id} id={overlay.id} data={overlay.data as GeoData}>
            {(overlay.layers as unknown as (LayerProps & { id: string })[]).map((layer) => (
              <Layer
                key={layer.id}
                {...layer}
                beforeId={content.layers[0]?.id as string | undefined}
              />
            ))}
          </GeoJSONSource>
        ))}
        <GeoJSONSource id={SOURCE.user} data={userData}>
          {renderLayers(userLayers)}
        </GeoJSONSource>
        <GeoJSONSource id={SOURCE.selected} data={selectedData}>
          {renderLayers(selectedLayersFor(markerScale))}
        </GeoJSONSource>
        <GeoJSONSource id={SOURCE.measure} data={measureData}>
          {renderLayers(measureLayers)}
        </GeoJSONSource>
        <GeoJSONSource id={DRAWING_SOURCE} data={drawingData(drawing)}>
          {renderLayers(drawingLayers(drawing))}
        </GeoJSONSource>
        <DrawingHandles handles={handles} onHandle={onHandle} />
      </Map>
      {/* The size of the map, and the pin that does not move with it. */}
      <View
        style={[StyleSheet.absoluteFill, styles.over]}
        onLayout={({ nativeEvent: { layout } }) =>
          setSize({ width: layout.width, height: layout.height })
        }>
        {pick?.floating && pick.covered && size && (
          <FloatingPin at={pickPoint(size, pick.covered)} />
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  over: { pointerEvents: 'none' },
});
