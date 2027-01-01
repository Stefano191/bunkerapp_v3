/**
 * Free roaming: the map follows you without a destination, and points out the places
 * around. Phones get a card at the bottom, wide screens a panel beside the map.
 */
import { useKeepAwake } from 'expo-keep-awake';
import { router, useIsFocused, usePathname, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Platform,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Icon, type IconName } from '@/components/icon';
import { Segments } from '@/components/segments';
import { SheetModal } from '@/components/sheet-modal';
import { Surface } from '@/components/surface';
import { Tappable } from '@/components/tappable';
import type { NearbyHit } from '@/data/remote/api';
import { toLiveId } from '@/data/remote/mappers';
import { LIVE_STATUS, statusOf } from '@/domain/live-map';
import type { Coordinates } from '@/domain/location';
import { SelectionDetails } from '@/features/details/location-details';
import { useBackHandler } from '@/features/explore/use-back-handler';
import { useLocationRecord } from '@/features/explore/use-explore-model';
import { LocationMap } from '@/features/map/location-map';
import type {
  CameraRequest,
  InViewFeature,
  MapContent,
  MapOverlay,
  MapStatus,
} from '@/features/map/map-contract';
import { openStyle } from '@/features/map/use-server-style';
import { openDirections } from '@/services/external-navigation';
import { useSettings } from '@/state/settings';
import { radius, space, useColorMode, useTheme, WIDE_BREAKPOINT } from '@/theme';

import { Celebration } from './celebration';
import { cameraView, fitView, TRAVEL_MODE, type ModeChoice } from './roam';
import { TargetCard } from './target-card';
import { Traveller } from './traveller';
import { TripStats, TripSummary } from './trip';
import { UpcomingList } from './upcoming-list';
import { useRoaming } from './use-roaming';
import { Puck, PUCK_SIZE, Radar } from './widgets';

const PANEL_WIDTH = 400;
/** Used until the card has been measured. */
const CARD_HEIGHT = 220;

const NO_CONTENT: MapContent = {
  headers: {},
  authPrefix: '',
  sources: {},
  layers: [],
  filter: null,
  photos: [],
  textureBase: '',
};
const NOTHING: never[] = [];
const ignore = () => {};
const LINE = { 'line-cap': 'round', 'line-join': 'round' };

const line = (points: readonly Coordinates[]) => ({
  type: 'FeatureCollection',
  features:
    points.length < 2
      ? []
      : [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: points.map((p) => [p.longitude, p.latitude]),
            },
          },
        ],
});

const CHOICES = [
  { value: 'detect', label: 'app.roam.detect', icon: 'explore' },
  { value: 'walk', label: 'app.nav.walk', icon: 'walk' },
  { value: 'bike', label: 'app.nav.bike', icon: 'bike' },
  { value: 'car', label: 'app.nav.car', icon: 'car' },
] as const satisfies { value: ModeChoice; label: string; icon: IconName }[];

export function RoamScreen({ initialChoice }: { initialChoice: ModeChoice }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const dark = useColorMode() === 'dark';
  const insets = useSafeAreaInsets();
  const { settings } = useSettings();
  const { width, height } = useWindowDimensions();
  // A phone on its side also has the room for a panel beside the map, not for a card.
  const wide = width >= WIDE_BREAKPOINT || (width > height && width >= 600);
  const short = height < 700;
  const panelWidth = Math.min(PANEL_WIDTH, Math.round(width * 0.46));

  const focused = useIsFocused();
  const pathname = usePathname();
  // Turn-by-turn navigation on top takes over the position until it is left.
  const paused = !focused && pathname === '/navigate';
  const roaming = useRoaming({ initialChoice, paused });
  const { live, mode, speed, target, trip } = roaming;
  // Browsers may refuse the lock, and releasing one never granted would throw.
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });

  const [headingChoice, setHeadingChoice] = useState<boolean | null>(null);
  // Walking off the road, a map with north up is easier to read.
  const headingUp = headingChoice ?? mode !== 'walk';
  const [following, setFollowing] = useState(true);
  const [overview, setOverview] = useState<CameraRequest | null>(null);
  const [zoomOffset, setZoomOffset] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [mapStatus, setMapStatus] = useState<MapStatus>('loading');
  const [listOpen, setListOpen] = useState(false);
  const [modeOpen, setModeOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [cardHeight, setCardHeight] = useState(CARD_HEIGHT);
  const details = useLocationRecord(detailsId);

  // The part of the map left free by the panels, which is where you are kept.
  const topBar = insets.top + 76;
  const left = wide ? insets.left + panelWidth + space.m : 0;
  // Further down the view when the map turns, to see more of what lies ahead.
  const ahead = headingUp ? Math.round(height * (wide ? 0.25 : 0.14)) : 0;
  const top = (wide ? 0 : topBar) + ahead;
  const bottom = wide ? 0 : cardHeight;

  const view = cameraView(mode, speed, headingUp);
  const latitude = live?.position.latitude;
  const longitude = live?.position.longitude;
  const bearing = headingUp ? (live?.heading ?? 0) : 0;
  const zoom = view.zoom + zoomOffset;
  const pitch = view.pitch;
  const followCamera = useMemo<CameraRequest | null>(
    () =>
      following && latitude !== undefined && longitude !== undefined
        ? {
            coordinates: { latitude, longitude },
            zoom,
            pitch,
            bearing,
            padding: { top, bottom, left, right: 0 },
            duration: 900,
            key: 0,
          }
        : null,
    [following, latitude, longitude, zoom, pitch, bearing, top, bottom, left],
  );

  const recenter = () => {
    setOverview(null);
    setZoomOffset(0);
    setFollowing(true);
  };
  const pan = () => {
    setOverview(null);
    setFollowing(false);
  };
  const toggleOverview = () => {
    if (overview || !live || !target) return recenter();
    const covered = { top: wide ? 0 : topBar, bottom, left, right: 0 };
    const fit = fitView(
      live.position,
      target.coordinates,
      width - covered.left,
      height - covered.top - covered.bottom,
    );
    setFollowing(false);
    setOverview({
      coordinates: fit.center,
      zoom: fit.zoom,
      pitch: 0,
      bearing: 0,
      padding: covered,
      key: 0,
    });
  };

  const position = live?.position;
  const goal = target?.coordinates;
  const overlays = useMemo<MapOverlay[]>(
    () => [
      {
        id: 'roam-trail',
        data: line(position ? [...trip.trail, position] : trip.trail),
        layers: [
          {
            id: 'roam-trail-line',
            type: 'line',
            source: 'roam-trail',
            layout: LINE,
            paint: {
              'line-color': '#ffffff',
              'line-width': 5,
              'line-opacity': 0.9,
              'line-dasharray': [0.1, 1.8],
            },
          },
        ],
      },
      {
        id: 'roam-way',
        data: line(position && goal ? [position, goal] : []),
        layers: [
          {
            id: 'roam-way-casing',
            type: 'line',
            source: 'roam-way',
            layout: LINE,
            paint: { 'line-color': '#1c2b23', 'line-width': 8, 'line-opacity': 0.55 },
          },
          {
            id: 'roam-way-line',
            type: 'line',
            source: 'roam-way',
            layout: LINE,
            paint: {
              'line-color': '#e8cd8e',
              'line-width': 4,
              'line-dasharray': [1.5, 1.6],
            },
          },
        ],
      },
    ],
    [position, goal, trip.trail],
  );

  const pick = (features: InViewFeature[]) => {
    const [feature] = features;
    if (!feature) return;
    const id = toLiveId(feature.id);
    const place: NearbyHit = roaming.places.find((p) => p.id === id) ?? {
      id,
      name: feature.title || t('app.common.unnamedPlace'),
      place: '',
      coordinates: feature.coordinates,
      status: statusOf(feature.status),
      type: '',
      war: '',
      builder: '',
    };
    roaming.choose(place);
  };

  const showDetails = (id: string) => {
    roaming.endCelebration();
    setListOpen(false);
    setSummaryOpen(false);
    if (wide) setDetailsId(id);
    else router.push({ pathname: '/location/[id]', params: { id } } as unknown as Href);
  };

  const navigateThere = () => {
    if (!target) return;
    const { id, coordinates, name } = target;
    // Browsers cannot guide turn by turn; a maps service does, beside this trip.
    if (Platform.OS === 'web') {
      openDirections(coordinates, name).catch(() => undefined);
      return;
    }
    router.push({
      pathname: '/navigate',
      params: {
        id,
        name,
        lat: String(coordinates.latitude),
        lng: String(coordinates.longitude),
        mode: TRAVEL_MODE[mode],
      },
    } as unknown as Href);
  };

  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const finish = () => {
    // Nothing to sum up when you have hardly moved.
    if (trip.metres < 30 && roaming.visits.length === 0) leave();
    else setSummaryOpen(true);
  };

  useBackHandler(() => {
    if (detailsId) setDetailsId(null);
    else finish();
    return true;
  });

  const keys = useRef<(key: string) => boolean>(() => false);
  useEffect(() => {
    keys.current = (key) => {
      if (key === 'ArrowLeft') roaming.previous();
      else if (key === 'ArrowRight') roaming.next();
      else if (key === 'p') roaming.togglePin();
      else if (key === 'r') recenter();
      else if (key === 'h') setHeadingChoice(!headingUp);
      else if (key === 'Escape') {
        if (detailsId) setDetailsId(null);
        else finish();
      } else return false;
      return true;
    };
  });
  const listening = focused && !summaryOpen && !modeOpen && !listOpen;
  useEffect(() => {
    if (typeof document === 'undefined' || !listening) return;
    function onKeyDown(event: KeyboardEvent) {
      const typing = /^(INPUT|TEXTAREA)$/.test((event.target as HTMLElement).tagName);
      if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
      if (!keys.current(event.key)) return;
      event.preventDefault();
      // The map would otherwise pan with the same arrow keys.
      event.stopPropagation();
    }
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [listening]);

  const mapStyle = roaming.basemap ?? (roaming.basemapFailed ? openStyle(dark) : null);
  const content = roaming.content ?? (roaming.basemapFailed ? NO_CONTENT : null);
  const puckX = left + (width - left) / 2;
  const puckY = top + (height - top - bottom) / 2;

  const modeLabel = t(CHOICES.find((c) => c.value === mode)!.label);
  const statusColor = target ? LIVE_STATUS[target.status].color : undefined;

  const celebration = roaming.celebration && (
    <Celebration
      key={roaming.celebration.id}
      place={roaming.celebration}
      onDetails={() => showDetails(roaming.celebration!.id)}
      onClose={roaming.endCelebration}
    />
  );

  const controls = (
    <>
      <Round
        icon="explore"
        label={t(headingUp ? 'app.roam.northUp' : 'app.roam.headingUp')}
        selected={headingUp}
        onPress={() => {
          setHeadingChoice(!headingUp);
          recenter();
        }}
      />
      <Round
        icon={roaming.muted ? 'mute' : 'volume'}
        label={t(roaming.muted ? 'app.nav.voiceOn' : 'app.nav.voiceOff')}
        onPress={roaming.toggleMute}
      />
      <Round
        icon="overview"
        label={t('app.roam.overview')}
        selected={overview !== null}
        onPress={toggleOverview}
      />
    </>
  );

  const recenterButton = !following && live && (
    <Animated.View entering={FadeIn} exiting={FadeOut}>
      <Button
        label={t('app.nav.recenter')}
        icon="navigate"
        pill
        variant="primary"
        onPress={recenter}
      />
    </Animated.View>
  );

  const radar = (size: number) =>
    live && (
      <Radar
        size={size}
        position={live.position}
        heading={live.heading}
        ranked={roaming.ranked}
        targetId={target?.id ?? null}
        onPress={toggleOverview}
      />
    );

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <StatusBar style={dark ? 'light' : 'dark'} />

      {mapStyle && content && live ? (
        <LocationMap
          key={attempt}
          mapStyle={mapStyle}
          content={content}
          aerial={null}
          relief={null}
          markerScale={settings.markerScale}
          selected={target?.coordinates ?? null}
          selectedColor={statusColor}
          userPosition={following ? null : live.position}
          measure={NOTHING}
          drawing={null}
          handles={NOTHING}
          onHandle={ignore}
          camera={overview ?? followCamera}
          overlays={overlays}
          onPan={pan}
          onSelect={(id, feature) => {
            if (id !== null && feature) pick([feature]);
          }}
          onChoose={pick}
          onStatusChange={setMapStatus}
        />
      ) : (
        <View style={[styles.waiting, { paddingLeft: left, paddingBottom: bottom }]}>
          <Traveller mode={mode} speed={roaming.problem ? 0 : 1.4} size={120} />
        </View>
      )}

      {mapStatus === 'error' && (
        <View style={[styles.retry, { top: topBar, left: left + space.m }]}>
          <Button
            label={t('app.map.mapFailed')}
            icon="refresh"
            pill
            onPress={() => {
              setMapStatus('loading');
              setAttempt((n) => n + 1);
            }}
          />
        </View>
      )}

      {live && following && (
        <View style={[styles.puck, { left: puckX - PUCK_SIZE / 2, top: puckY - PUCK_SIZE / 2 }]}>
          <Puck mode={mode} speed={speed} heading={live.heading - bearing} />
        </View>
      )}

      {wide ? (
        <>
          <Surface
            style={[
              styles.panel,
              {
                left: insets.left + space.m,
                width: panelWidth,
                top: insets.top + space.m,
                bottom: insets.bottom + space.m,
              },
            ]}>
            {detailsId && details ? (
              <>
                <View style={styles.panelHead}>
                  <Button
                    label={t('app.common.back')}
                    icon="back"
                    pill
                    onPress={() => setDetailsId(null)}
                  />
                </View>
                <View style={styles.fill}>
                  <SelectionDetails key={detailsId} selection={details} />
                </View>
              </>
            ) : (
              <>
                <View style={styles.panelHead}>
                  <Button
                    label={t('app.roam.stop')}
                    icon="close"
                    iconOnly
                    pill
                    onPress={finish}
                  />
                  <View style={styles.fill}>
                    <AppText variant="heading" numberOfLines={1}>
                      {t('app.roam.title')}
                    </AppText>
                    <AppText variant="small" muted numberOfLines={1}>
                      {roaming.choice === 'detect'
                        ? `${modeLabel} · ${t('app.roam.detect')}`
                        : modeLabel}
                    </AppText>
                  </View>
                  <Traveller mode={mode} speed={speed} size={56} />
                </View>
                <ScrollView contentContainerStyle={styles.panelBody}>
                  <Segments
                    options={CHOICES.map(({ value, label }) => ({
                      value,
                      label: t(label),
                      grow: value === 'detect' ? 1.6 : undefined,
                    }))}
                    selected={roaming.choice}
                    onSelect={roaming.setChoice}
                  />
                  <TripStats trip={trip} elapsedMs={roaming.elapsedMs} speed={speed} />
                  <View style={[styles.box, { borderColor: theme.border }]}>
                    <TargetCard
                      roaming={roaming}
                      onDetails={showDetails}
                      onNavigate={navigateThere}
                    />
                  </View>
                  {roaming.ranked.length > 1 && (
                    <>
                      <AppText variant="heading">{t('app.roam.upcoming')}</AppText>
                      <UpcomingList roaming={roaming} />
                    </>
                  )}
                </ScrollView>
              </>
            )}
          </Surface>
          <View
            style={[
              styles.corner,
              { top: insets.top + space.l, right: insets.right + space.l },
            ]}>
            {radar(short ? 104 : 180)}
          </View>
          <View
            style={[
              styles.desktopTools,
              { bottom: insets.bottom + space.l, right: insets.right + space.l },
            ]}>
            {controls}
            {/* A short screen is pinched to zoom. */}
            {!short && (
              <Surface style={styles.zoom}>
                <Button
                  label={t('app.map.zoomIn')}
                  icon="plus"
                  iconOnly
                  pill
                  variant="ghost"
                  onPress={() => setZoomOffset((z) => Math.min(3, z + 1))}
                />
                <Button
                  label={t('app.map.zoomOut')}
                  icon="minus"
                  iconOnly
                  pill
                  variant="ghost"
                  onPress={() => setZoomOffset((z) => Math.max(-6, z - 1))}
                />
              </Surface>
            )}
          </View>
          <View style={[styles.desktopCenter, { left, bottom: insets.bottom + space.l }]}>
            {recenterButton}
          </View>
          <View style={[styles.desktopCenter, { left, top: insets.top + space.l }]}>
            <View style={styles.celebration}>{celebration}</View>
          </View>
        </>
      ) : (
        <>
          {/* Keeps the status bar readable over satellite imagery. */}
          <View
            style={[
              styles.scrim,
              {
                height: insets.top + space.l,
                experimental_backgroundImage: `linear-gradient(to bottom, ${theme.glass}, transparent)`,
              },
            ]}
          />
          <View style={[styles.topBar, { top: insets.top + space.s }]}>
            <Surface style={styles.stopSurface}>
              <Button
                label={t('app.roam.stop')}
                icon="close"
                iconOnly
                pill
                variant="ghost"
                onPress={finish}
              />
            </Surface>
            <Surface style={styles.stats}>
              <TripStats trip={trip} elapsedMs={roaming.elapsedMs} speed={speed} />
            </Surface>
            <Tappable
              accessibilityRole="button"
              accessibilityLabel={`${t('app.roam.mode')}: ${modeLabel}`}
              onPress={() => setModeOpen(true)}>
              <Surface style={styles.mode}>
                <Traveller mode={mode} speed={speed} size={36} />
                <AppText style={styles.modeText} numberOfLines={1}>
                  {modeLabel}
                </AppText>
                {roaming.choice === 'detect' && (
                  <View style={styles.detected}>
                    <Icon name="explore" color={theme.accent} size={12} />
                  </View>
                )}
              </Surface>
            </Tappable>
          </View>

          {roaming.celebration ? (
            <View style={[styles.celebrationPhone, { top: topBar }]}>{celebration}</View>
          ) : (
            <View style={[styles.rail, { top: topBar }]}>
              {radar(108)}
              {controls}
            </View>
          )}

          <View style={[styles.recenter, { bottom: cardHeight + space.m }]}>{recenterButton}</View>

          <Animated.View
            entering={SlideInDown.duration(320)}
            onLayout={(event) => setCardHeight(event.nativeEvent.layout.height)}
            style={[
              styles.card,
              {
                backgroundColor: theme.surface,
                boxShadow: theme.shadow,
                paddingBottom: insets.bottom + space.m,
              },
            ]}>
            <TargetCard
              roaming={roaming}
              onDetails={showDetails}
              onNavigate={navigateThere}
              onList={() => setListOpen(true)}
            />
          </Animated.View>
        </>
      )}

      <SheetModal
        visible={listOpen}
        title={t('app.roam.upcoming')}
        onClose={() => setListOpen(false)}>
        <UpcomingList roaming={roaming} onChoose={() => setListOpen(false)} />
      </SheetModal>

      <SheetModal
        visible={modeOpen}
        title={t('app.roam.mode')}
        onClose={() => setModeOpen(false)}>
        {CHOICES.map(({ value, label, icon }) => (
          <Button
            key={value}
            label={t(label)}
            icon={icon}
            selected={roaming.choice === value}
            onPress={() => {
              roaming.setChoice(value);
              setModeOpen(false);
              recenter();
            }}
          />
        ))}
      </SheetModal>

      <TripSummary
        visible={summaryOpen}
        trip={trip}
        elapsedMs={roaming.elapsedMs}
        mode={mode}
        visits={roaming.visits}
        onContinue={() => setSummaryOpen(false)}
        onDone={() => {
          setSummaryOpen(false);
          leave();
        }}
        onOpen={showDetails}
      />
    </View>
  );
}

function Round({
  icon,
  label,
  selected,
  onPress,
}: {
  icon: IconName;
  label: string;
  selected?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      aria-pressed={selected}
      onDark={selected}
      onPress={onPress}
      style={[
        styles.round,
        { backgroundColor: selected ? theme.primary : theme.surface, boxShadow: theme.shadow },
        Platform.OS === 'web' && ({ outlineOffset: 2 } as ViewStyle),
      ]}>
      <Icon name={icon} color={selected ? theme.onPrimary : theme.text} size={22} />
    </Tappable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: 'hidden' },
  fill: { flex: 1 },
  waiting: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  retry: { position: 'absolute' },
  puck: { position: 'absolute', pointerEvents: 'none' },
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, pointerEvents: 'none' },
  topBar: {
    position: 'absolute',
    left: space.s,
    right: space.s,
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: space.s,
  },
  stopSurface: { justifyContent: 'center', padding: 2, borderRadius: radius.l },
  stats: { flex: 1, justifyContent: 'center', paddingHorizontal: space.xs, minHeight: 60 },
  mode: { width: 68, minHeight: 60, alignItems: 'center', justifyContent: 'center' },
  modeText: { fontSize: 11, lineHeight: 14, fontWeight: '700' },
  // Marks that the way of travelling is followed automatically.
  detected: { position: 'absolute', top: 5, right: 5 },
  rail: { position: 'absolute', right: space.s, gap: space.m, alignItems: 'flex-end' },
  round: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  recenter: { position: 'absolute', left: space.m },
  card: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: space.m,
    borderTopLeftRadius: radius.l,
    borderTopRightRadius: radius.l,
  },
  celebrationPhone: { position: 'absolute', left: space.s, right: space.s },
  panel: { position: 'absolute', overflow: 'hidden' },
  panelHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    padding: space.m,
  },
  panelBody: { padding: space.m, paddingTop: 0, gap: space.m },
  box: { borderWidth: 1, borderRadius: radius.m, padding: space.m },
  corner: { position: 'absolute' },
  desktopTools: { position: 'absolute', gap: space.s, alignItems: 'center' },
  zoom: { padding: 2, borderRadius: radius.pill },
  desktopCenter: { position: 'absolute', right: 0, alignItems: 'center', pointerEvents: 'box-none' },
  celebration: { width: 400, pointerEvents: 'box-none' },
});
