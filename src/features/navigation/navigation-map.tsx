import {
  Camera,
  GeoJSONSource,
  Images,
  Layer,
  Map,
  type CameraRef,
} from '@maplibre/maplibre-react-native';
import type { StyleSpecification } from 'maplibre-gl';
import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Coordinates } from '@/domain/location';
import { bearingBetween, sliceRoute, type NavRoute, type TravelMode } from '@/domain/navigation';
import type { MapContent } from '@/features/map/map-contract';
import { PlaceLayers } from '@/features/map/place-layers.native';
import { fadeLayers } from '@/features/map/scale-layers';

import { Puck, PUCK_SIZE } from './puck';
import type { Live } from './use-navigation';

const FLIGHT_MS = 1800;

type Props = {
  mapStyle: string | StyleSpecification;
  routes: NavRoute[];
  choice: number;
  onChoose: (index: number) => void;
  origin: Coordinates | null;
  destination: Coordinates;
  mode: TravelMode;
  /** Guidance while navigating; `null` while previewing. */
  live: Live | null;
  /** Whether the camera follows the position. */
  following: boolean;
  /** Shows the whole remaining route instead. */
  overview: boolean;
  onPan: () => void;
  /** Screen space covered by the panels around the map. */
  insets: { top: number; bottom: number; left: number };
  /** The places of the map, and the one being passed. */
  content: MapContent | null;
  passing: Coordinates | null;
};

type Position = [number, number];
const at = ({ longitude, latitude }: Coordinates): Position => [longitude, latitude];

const line = (points: Coordinates[], properties: object = {}) => ({
  type: 'Feature' as const,
  properties,
  geometry: { type: 'LineString' as const, coordinates: points.map(at) },
});
const point = (coordinates: Coordinates, properties: object = {}) => ({
  type: 'Feature' as const,
  properties,
  geometry: { type: 'Point' as const, coordinates: at(coordinates) },
});
const collection = <F,>(features: F[]) => ({ type: 'FeatureCollection' as const, features });

function boundsOf(points: Coordinates[]): [number, number, number, number] {
  const longitudes = points.map((p) => p.longitude);
  const latitudes = points.map((p) => p.latitude);
  return [
    Math.min(...longitudes),
    Math.min(...latitudes),
    Math.max(...longitudes),
    Math.max(...latitudes),
  ];
}

/** Closer when slow or about to turn, further out at speed. */
function cameraFor(mode: TravelMode, live: Live) {
  const { speed, progress, onFoot } = live;
  if (onFoot !== null || mode === 'pedestrian') {
    return { zoom: progress.toNext < 40 ? 18.4 : 17.8, pitch: 45 };
  }
  if (mode === 'bicycle') return { zoom: progress.toNext < 80 ? 18 : 17.2, pitch: 52 };
  const cruise = speed > 22 ? 15.3 : speed > 14 ? 16 : 16.8;
  return { zoom: progress.toNext < 180 ? Math.max(cruise, 17.5) : cruise, pitch: 56 };
}

const width = (scale: number) =>
  ['interpolate', ['linear'], ['zoom'], 10, 4 * scale, 15, 7 * scale, 19, 15 * scale] as const;
const LINE = { 'line-cap': 'round', 'line-join': 'round' } as const;

/** Room around a framed route. Padding larger than the map would break the camera. */
function framing(insets: Props['insets'], height: number) {
  const top = insets.top + 24;
  return {
    top,
    bottom: Math.max(24, Math.min(insets.bottom + 24, height - top - 80)),
    left: insets.left + 48,
    right: 72,
  };
}

export function NavigationMap({
  mapStyle,
  routes,
  choice,
  onChoose,
  origin,
  destination,
  mode,
  live,
  following,
  overview,
  onPan,
  insets,
  content,
  passing,
}: Props) {
  const camera = useRef<CameraRef>(null);
  const [loaded, setLoaded] = useState(false);
  const [height, setHeight] = useState(0);
  const flying = useRef(0);
  const movedAt = useRef(0);
  const flown = useRef(false);

  const route = live?.route ?? routes[choice];
  // Keeps the position in the lower part of the screen, so more road shows ahead.
  const top = Math.max(insets.top, Math.round(height * 0.42));
  const view = live ? cameraFor(mode, live) : null;

  useEffect(() => {
    if (!loaded || height === 0) return;
    const margin = framing(insets, height);
    if (!live) {
      flown.current = false;
      const points = [...(route?.points ?? []), destination, ...(origin ? [origin] : [])];
      if (points.length > 1) {
        camera.current?.fitBounds(boundsOf(points), {
          padding: margin,
          duration: 900,
          pitch: 0,
          bearing: 0,
        });
      } else {
        camera.current?.easeTo({ center: at(destination), zoom: 13, duration: 600 });
      }
      return;
    }
    if (overview || !following) {
      // Following again later starts with a smooth flight back.
      flown.current = false;
      return;
    }
    const now = Date.now();
    const target = {
      center: at(live.position),
      bearing: live.bearing,
      ...cameraFor(mode, live),
      padding: { top, bottom: insets.bottom, left: insets.left, right: 0 },
    };
    if (!flown.current) {
      flown.current = true;
      flying.current = now + FLIGHT_MS;
      camera.current?.flyTo({ ...target, duration: FLIGHT_MS });
    } else if (now >= flying.current) {
      // Matching the time between fixes keeps the movement continuous.
      const duration = Math.max(300, Math.min(1100, now - movedAt.current));
      camera.current?.easeTo({ ...target, duration, easing: 'linear' });
    }
    movedAt.current = now;
    // Moves with each new fix; the route and destination change along with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, height, live, following, overview, route, insets.top, insets.bottom, insets.left]);

  // The overview is framed once, not on every fix, so it can be explored.
  useEffect(() => {
    if (!loaded || !live || !overview) return;
    const end = live.route.metres;
    camera.current?.fitBounds(
      boundsOf([...sliceRoute(live.route, live.progress.snapped.along, end), destination]),
      { padding: framing(insets, height), duration: 900, pitch: 0, bearing: 0 },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overview, route]);

  const travelled = live ? live.progress.snapped.along : 0;
  const ahead = route ? sliceRoute(route, travelled, Infinity) : [];
  const behind = route && travelled > 1 ? sliceRoute(route, 0, travelled) : [];

  // A white arrow over the road shows the shape of the next turn.
  const step = live && live.onFoot === null ? live.route.steps[live.progress.next] : null;
  let turn: Coordinates[] = [];
  if (live && step && live.progress.next < live.route.steps.length - 1) {
    const where = live.route.along[step.beginIndex];
    // Roundabouts need a longer arrow to show the way round.
    turn = sliceRoute(live.route, where - 35, where + (step.type === 26 ? 70 : 35));
  }

  const roadEnd = route?.points.at(-1);
  const onFootFrom = live?.onFoot != null ? live.position : roadEnd;

  // While the whole route is looked at, the places step back so that it stands out.
  const faded = !live || overview;
  const places = useMemo(
    () => content && { ...content, layers: fadeLayers(content.layers, faded ? 0.4 : 1) },
    [content, faded],
  );

  return (
    <View
      style={styles.fill}
      onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>
      <Map
        style={styles.fill}
        mapStyle={mapStyle as ComponentProps<typeof Map>['mapStyle']}
        attribution={false}
        logo={false}
        compass={false}
        onDidFinishLoadingMap={() => setLoaded(true)}
        onRegionWillChange={(event) => {
          if (event.nativeEvent.userInteraction) onPan();
        }}>
        <Camera
          ref={camera}
          initialViewState={{ center: at(origin ?? destination), zoom: 13 }}
        />
        <Images images={{ 'nav-arrow': require('@/assets/images/nav-arrow.png') }} />

        <GeoJSONSource
          id="nav-alternatives"
          data={collection(
            live
              ? []
              : routes.flatMap((r, index) => (index === choice ? [] : [line(r.points, { index })])),
          )}
          onPress={(event) => {
            const index = event.nativeEvent.features[0]?.properties?.index;
            if (typeof index === 'number') onChoose(index);
          }}>
          <Layer
            id="nav-alternatives-casing"
            type="line"
            layout={LINE}
            paint={{ 'line-color': '#5b6b85', 'line-width': width(1.5) as never }}
          />
          <Layer
            id="nav-alternatives-line"
            type="line"
            layout={LINE}
            paint={{ 'line-color': '#b9c3d6', 'line-width': width(1) as never }}
          />
        </GeoJSONSource>

        <GeoJSONSource id="nav-behind" data={collection(behind.length ? [line(behind)] : [])}>
          <Layer
            id="nav-behind-line"
            type="line"
            layout={LINE}
            paint={{ 'line-color': '#8d99ae', 'line-width': width(1.2) as never }}
          />
        </GeoJSONSource>

        <GeoJSONSource id="nav-route" data={collection(ahead.length ? [line(ahead)] : [])}>
          <Layer
            id="nav-route-casing"
            type="line"
            layout={LINE}
            paint={{ 'line-color': '#0b3d91', 'line-width': width(1.7) as never }}
          />
          <Layer
            id="nav-route-line"
            type="line"
            layout={LINE}
            paint={{ 'line-color': '#3b8cff', 'line-width': width(1.15) as never }}
          />
        </GeoJSONSource>

        <GeoJSONSource
          id="nav-on-foot"
          data={collection(onFootFrom ? [line([onFootFrom, destination])] : [])}>
          <Layer
            id="nav-on-foot-line"
            type="line"
            layout={LINE}
            paint={{ 'line-color': '#0b3d91', 'line-width': 4, 'line-dasharray': [0.5, 2] }}
          />
        </GeoJSONSource>

        <GeoJSONSource id="nav-turn" data={collection(turn.length > 1 ? [line(turn)] : [])}>
          <Layer
            id="nav-turn-casing"
            type="line"
            layout={LINE}
            paint={{ 'line-color': '#0b2e6e', 'line-width': width(1.15) as never }}
          />
          <Layer
            id="nav-turn-line"
            type="line"
            layout={LINE}
            paint={{ 'line-color': '#ffffff', 'line-width': width(0.75) as never }}
          />
        </GeoJSONSource>
        <GeoJSONSource
          id="nav-turn-head"
          data={collection(
            turn.length > 1
              ? [point(turn.at(-1)!, { bearing: bearingBetween(turn.at(-2)!, turn.at(-1)!) })]
              : [],
          )}>
          <Layer
            id="nav-turn-head-symbol"
            type="symbol"
            layout={{
              'icon-image': 'nav-arrow',
              'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.22, 19, 0.5],
              'icon-rotate': ['get', 'bearing'],
              'icon-rotation-alignment': 'map',
              'icon-pitch-alignment': 'map',
              'icon-allow-overlap': true,
              'icon-ignore-placement': true,
            }}
          />
        </GeoJSONSource>

        {/* Every place, under all the route lines so that the route stays clear. */}
        {places && <PlaceLayers content={places} beforeId="nav-alternatives-casing" />}
        {/* A ring round the place being pointed out. */}
        <GeoJSONSource id="nav-passing" data={collection(passing ? [point(passing)] : [])}>
          <Layer
            id="nav-passing-glow"
            type="circle"
            beforeId="nav-alternatives-casing"
            paint={{
              'circle-radius': 32,
              'circle-color': '#ffb000',
              'circle-opacity': 0.3,
              'circle-stroke-color': '#ffb000',
              'circle-stroke-width': 4,
              'circle-pitch-alignment': 'map',
            }}
          />
        </GeoJSONSource>

        <GeoJSONSource id="nav-destination" data={collection([point(destination)])}>
          <Layer
            id="nav-destination-halo"
            type="circle"
            paint={{ 'circle-radius': 17, 'circle-color': '#e5383b', 'circle-opacity': 0.25 }}
          />
          <Layer
            id="nav-destination-dot"
            type="circle"
            paint={{
              'circle-radius': 8,
              'circle-color': '#e5383b',
              'circle-stroke-color': '#ffffff',
              'circle-stroke-width': 3,
            }}
          />
        </GeoJSONSource>

        {/* Marks the position when the camera is elsewhere. */}
        <GeoJSONSource
          id="nav-position"
          data={collection(
            live && (!following || overview)
              ? [point(live.position)]
              : !live && origin
                ? [point(origin)]
                : [],
          )}>
          <Layer
            id="nav-position-dot"
            type="circle"
            paint={{
              'circle-radius': 9,
              'circle-color': '#1d6fe8',
              'circle-stroke-color': '#ffffff',
              'circle-stroke-width': 3,
            }}
          />
        </GeoJSONSource>
      </Map>

      {live && following && !overview && view && height > 0 && (
        <View
          style={[
            styles.puck,
            { left: insets.left, top: (top + height - insets.bottom) / 2 - PUCK_SIZE / 2 },
          ]}>
          <Puck tilt={view.pitch} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  puck: { position: 'absolute', left: 0, right: 0, alignItems: 'center', pointerEvents: 'none' },
});
