import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { Banner } from '@/components/banner';
import { Button } from '@/components/button';
import { SheetModal } from '@/components/sheet-modal';
import { Surface } from '@/components/surface';
import { AppText } from '@/components/app-text';
import { env } from '@/config/env';
import { distanceMetres, formatDistance } from '@/domain/geo';
import { LIVE_STATUS, statusOf } from '@/domain/live-map';
import type { Coordinates } from '@/domain/location';
import type { AddPlace } from '@/features/add-place/use-add-place';
import { LocationMap } from '@/features/map/location-map';
import type { MapStatus, Padding } from '@/features/map/map-contract';
import { openDirections } from '@/services/external-navigation';
import { useExplore } from '@/state/explore';
import { useSettings } from '@/state/settings';
import { radius, space, useTheme } from '@/theme';

import type { ExploreModel } from './use-explore-model';

const NO_LINE: Coordinates[] = [];

type MapProps = {
  model: ExploreModel;
  /** Attempt counter; changing it recreates the map after a failure. */
  attempt: number;
  selectionPadding?: Padding;
  onStatusChange: (status: MapStatus) => void;
  /** While a place is being added, the map is the position picker. */
  add: AddPlace;
  /** What covers the map while the pin is being placed; `null` until laid out. */
  covered?: Padding | null;
};

export function ExploreMap({
  model,
  attempt,
  selectionPadding,
  onStatusChange,
  add,
  covered = null,
}: MapProps) {
  const explore = useExplore();
  const { guide } = explore;
  const picking = add.active && add.stage === 'pick';
  const guideLine =
    guide.target && model.userPosition
      ? [
          model.userPosition,
          ...(guide.route?.points.slice(1) ?? []),
          guide.target.coordinates,
        ]
      : null;

  // Built once the server's basemap is known, rather than first with a stand-in.
  const mapStyle = model.serverBasemap ?? (model.styleError ? env.mapStyleUrl : null);
  if (!mapStyle) return null;

  return (
    <LocationMap
      key={attempt}
      mapStyle={mapStyle}
      content={model.content}
      aerial={model.aerial}
      relief={model.relief}
      markerScale={model.markerScale}
      selected={
        add.active
          ? picking || add.drawing
            ? null
            : add.position
          : model.placesHidden
            ? null
            : model.selectedCoordinates
      }
      selectedColor={add.active ? undefined : model.selectedColor}
      userPosition={model.userPosition}
      measure={explore.measure ?? guideLine ?? NO_LINE}
      drawing={add.active && add.stage !== 'done' ? add.drawing : null}
      handles={add.handles}
      onHandle={add.handle}
      camera={explore.camera}
      onSelect={(id, feature) => {
        if (!add.active) model.openFromMap(id, selectionPadding, feature);
      }}
      onChoose={(features) => {
        if (!add.active) model.setChoices(features);
      }}
      onMeasurePoint={
        picking
          ? add.drawing
            ? add.addPoint
            : add.placePin
          : explore.measure
            ? (point) => explore.setMeasure((points) => [...(points ?? []), point])
            : undefined
      }
      onViewChange={explore.setView}
      pick={
        picking
          ? {
              covered,
              pin: add.mode === 'point' ? (add.handles[0]?.coordinates ?? null) : null,
              floating: add.floating,
              onView: add.report,
            }
          : undefined
      }
      onStatusChange={onStatusChange}
    />
  );
}

/**
 * Map layers, distance tool and position buttons. Vertical is the phone arrangement:
 * one compact group with the position button below it.
 */
export function MapTools({
  vertical,
  list,
  layers,
}: {
  vertical?: boolean;
  /** On phones the list of places is opened from here. */
  list?: { label: string; onPress: () => void };
  /** Opens and closes the card with the map layers. */
  layers: { open: boolean; onPress: () => void };
}) {
  const { measure, setMeasure, locate, position, view, userPosition, startAdding } = useExplore();
  const { settings } = useSettings();
  const { t } = useTranslation();
  const locating = position.status === 'locating';
  const variant = vertical ? 'ghost' : 'secondary';

  const buttons = (
    <>
      {list && (
        <Button
          label={list.label}
          icon="list"
          iconOnly
          pill
          variant="ghost"
          onPress={list.onPress}
        />
      )}
      <Button
        label={t('new_location.title')}
        icon="addPlace"
        iconOnly={vertical}
        pill
        variant={variant}
        // The new place starts where the map (or else the user) is.
        onPress={() => startAdding(view?.center ?? userPosition ?? undefined)}
      />
      <Button
        label={t('app.map.layers')}
        // Hidden places are easy to forget, so the button says so.
        icon={settings.hidePlaces ? 'hidden' : 'layers'}
        iconOnly={vertical}
        pill
        variant={variant}
        selected={layers.open}
        onPress={layers.onPress}
      />
      <Button
        label={t('app.map.measure')}
        icon="measure"
        iconOnly={vertical}
        pill
        variant={variant}
        selected={measure !== null}
        onPress={() => setMeasure((points) => (points ? null : []))}
      />
    </>
  );

  const locateButton = (
    <Pulse active={locating}>
      <Button
        label={t(locating ? 'app.map.locating' : 'app.map.myLocation')}
        icon="locate"
        iconOnly={vertical}
        pill
        variant="location"
        disabled={locating}
        onPress={() => locate()}
        style={vertical && styles.locate}
      />
    </Pulse>
  );

  return (
    <View style={[styles.stack, vertical && styles.stackVertical]}>
      {vertical ? (
        <>
          <Surface style={styles.group}>{buttons}</Surface>
          {locateButton}
        </>
      ) : (
        <View style={styles.tools}>
          {buttons}
          {locateButton}
        </View>
      )}
    </View>
  );
}

/** Zoom buttons for pointer devices, styled like the rest of the app. */
export function ZoomControls() {
  const { t } = useTranslation();
  const { zoomBy } = useExplore();
  return (
    <Surface style={styles.group}>
      <Button
        label={t('app.map.zoomIn')}
        icon="plus"
        iconOnly
        pill
        variant="ghost"
        onPress={() => zoomBy(1)}
      />
      <Button
        label={t('app.map.zoomOut')}
        icon="minus"
        iconOnly
        pill
        variant="ghost"
        onPress={() => zoomBy(-1)}
      />
    </Surface>
  );
}

/** Breathes while something is being searched for, like the old GPS button. */
function Pulse({ active, children }: { active: boolean; children: React.ReactNode }) {
  const scale = useSharedValue(1);
  useEffect(() => {
    scale.value = active ? withRepeat(withTiming(1.14, { duration: 600 }), -1, true) : withTiming(1);
  }, [active, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** Distance to the place being walked to, kept up to date while moving. */
export function GuideCard() {
  const { t } = useTranslation();
  const { guide, userPosition, measure } = useExplore();
  if (!guide.target || measure) return null;
  const { target, route, problem } = guide;
  const direct = userPosition ? distanceMetres(userPosition, target.coordinates) : null;

  return (
    <Surface style={styles.measure}>
      <View style={styles.guideText}>
        <AppText style={styles.total} accessibilityLiveRegion="polite">
          {problem ??
            (guide.arrived
              ? t('app.nav.arrived')
              : direct === null
                ? t('app.map.finding')
                : t('app.map.toGo', { distance: formatDistance(direct) }))}
        </AppText>
        <AppText variant="small" muted numberOfLines={1} style={styles.guideName}>
          {target.name} ·{' '}
          {route
            ? t('app.map.onFoot', { distance: formatDistance(route.metres) })
            : t('app.map.straightLine')}
        </AppText>
      </View>
      <Button
        label={t('app.map.openInMaps')}
        icon="directions"
        iconOnly
        pill
        onPress={() => openDirections(target.coordinates, target.name).catch(() => undefined)}
      />
      <Button label={t('app.map.stop')} pill variant="primary" onPress={guide.stop} />
    </Surface>
  );
}

export function MeasureCard() {
  const { t } = useTranslation();
  const { measure, setMeasure } = useExplore();
  if (!measure) return null;
  const total = measure.reduce(
    (sum, point, i) => (i === 0 ? 0 : sum + distanceMetres(measure[i - 1], point)),
    0,
  );
  return (
    <Surface style={styles.measure}>
      <AppText style={[styles.total, styles.grow]} accessibilityLiveRegion="polite">
        {measure.length < 2 ? t('app.map.tapToMeasure') : formatDistance(total)}
      </AppText>
      <Button
        label={t('app.map.undo')}
        pill
        disabled={measure.length === 0}
        onPress={() => setMeasure((points) => points?.slice(0, -1) ?? null)}
      />
      <Button
        label={t('app.common.done')}
        pill
        variant="primary"
        onPress={() => setMeasure(() => null)}
      />
    </Surface>
  );
}

export function MapNotices({
  model,
  mapStatus,
  onRetryMap,
  selectionPadding,
}: {
  model: ExploreModel;
  mapStatus: MapStatus;
  onRetryMap: () => void;
  selectionPadding?: Padding;
}) {
  const { position, dismissPositionProblem } = useExplore();
  const theme = useTheme();
  const { t } = useTranslation();

  return (
    <View style={styles.notices}>
      <SheetModal
        visible={model.choices.length > 0}
        title={t('map_items.multiple_markers_popup.title')}
        onClose={() => model.setChoices([])}>
        {model.choices.map((choice) => (
          <Button
            key={choice.id}
            label={choice.title || t('map_items.multiple_markers_popup.feature_unknown')}
            dot={LIVE_STATUS[statusOf(choice.status)].color}
            onPress={() => model.openFromMap(String(choice.id), selectionPadding)}
          />
        ))}
      </SheetModal>
      {model.styleError && (
        <Banner
          message={t('app.map.styleFailed')}
          action={{ label: t('app.common.retry'), onPress: model.retryStyle }}
        />
      )}
      {model.offline && <Banner message={t('app.map.offline')} />}
      {model.aerialFailed && (
        <Banner
          message={t('app.imagery.unavailable')}
          action={{ label: t('app.common.retry'), onPress: model.retryAerial }}
        />
      )}
      {mapStatus === 'error' && (
        <Banner
          message={t('app.map.mapFailed')}
          action={{ label: t('app.common.retry'), onPress: onRetryMap }}
        />
      )}
      {mapStatus === 'loading' && (
        <View style={[styles.loading, { backgroundColor: theme.surface }]}>
          <AppText variant="small" muted>
            {t('app.map.loading')}
          </AppText>
        </View>
      )}
      {position.status === 'denied' && (
        <Banner
          message={t(Platform.OS === 'web' ? 'app.map.blockedWeb' : 'app.map.permissionOff')}
          action={
            Platform.OS !== 'web' && !position.canAskAgain
              ? { label: t('app.common.settings'), onPress: () => Linking.openSettings() }
              : undefined
          }
          onDismiss={dismissPositionProblem}
        />
      )}
      {position.status === 'unavailable' && (
        <Banner
          message={t(
            position.reason === 'services-off' ? 'app.map.servicesOff' : 'app.map.noPosition',
          )}
          onDismiss={dismissPositionProblem}
        />
      )}
      {model.warning && <Banner message={model.warning} />}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space.s, alignItems: 'flex-end', pointerEvents: 'box-none' },
  stackVertical: { gap: space.m, alignItems: 'center' },
  group: { padding: 2, borderRadius: radius.pill, alignItems: 'center' },
  locate: { width: 56, height: 56 },
  guideText: { flex: 1, flexShrink: 1 },
  guideName: { paddingHorizontal: space.s },
  tools: { flexDirection: 'row', gap: space.s, pointerEvents: 'box-none' },
  measure: { flexDirection: 'row', alignItems: 'center', gap: space.s, padding: space.s },
  total: { fontSize: 18, fontWeight: '800', paddingHorizontal: space.s },
  grow: { flexGrow: 1, flexShrink: 1 },
  notices: { gap: space.s, pointerEvents: 'box-none' },
  loading: {
    alignSelf: 'center',
    paddingHorizontal: space.l,
    paddingVertical: space.xs,
    borderRadius: 999,
  },
});
