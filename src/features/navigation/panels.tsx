/** The panels over the navigation map: route preview, turn banner and trip bar. */
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Icon, type IconName } from '@/components/icon';
import { Tappable } from '@/components/tappable';
import { distanceMetres, formatDistance } from '@/domain/geo';
import { bearingBetween, type TravelMode } from '@/domain/navigation';
import { VisitedMark } from '@/features/visits/visited-mark';
import { useUserData } from '@/state/user-data';
import { radius, space, useTheme } from '@/theme';

import { arrivalTime, formatDuration, maneuverIcon } from './maneuver';
import type { Destination, Live, Navigation } from './use-navigation';

/** The slate of the old app's bars. */
const BANNER = '#3e444b';
const BANNER_MUTED = '#d0d5dc';

const MODES = [
  { value: 'auto', label: 'app.nav.car', icon: 'car' },
  { value: 'bicycle', label: 'app.nav.bike', icon: 'bike' },
  { value: 'pedestrian', label: 'app.nav.walk', icon: 'walk' },
] as const satisfies { value: TravelMode; label: string; icon: IconName }[];

export function PreviewPanel({
  navigation,
  destination,
  onSteps,
}: {
  navigation: Navigation;
  destination: Destination;
  onSteps: () => void;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const { position, plan, mode, setMode, choice, setChoice, start } = navigation;

  return (
    <View style={styles.preview}>
      <View>
        <AppText variant="heading" numberOfLines={2}>
          {destination.name}
        </AppText>
        <AppText variant="small" muted>
          {t('app.nav.fromYou')}
        </AppText>
      </View>

      <View style={[styles.modes, { backgroundColor: theme.surfaceMuted }]}>
        {MODES.map(({ value, label, icon }) => {
          const chosen = mode === value;
          const color = chosen ? theme.onPrimary : theme.text;
          return (
            <Tappable
              key={value}
              accessibilityRole="button"
              accessibilityLabel={t(label)}
              accessibilityState={{ selected: chosen }}
              onPress={() => setMode(value)}
              style={[styles.mode, chosen && { backgroundColor: theme.primary }]}>
              <Icon name={icon} color={color} />
              <AppText variant="small" style={[styles.bold, { color }]}>
                {t(label)}
              </AppText>
            </Tappable>
          );
        })}
      </View>

      {position.status === 'ready' && position.data.status !== 'ok' ? (
        <View style={styles.message}>
          <AppText>
            {t(
              position.data.status === 'denied'
                ? 'app.nav.permission'
                : position.data.reason === 'services-off'
                  ? 'app.map.servicesOff'
                  : 'app.nav.noFix',
            )}
          </AppText>
          <Button label={t('app.common.tryAgain')} pill variant="primary" onPress={position.retry} />
        </View>
      ) : plan.status === 'error' ? (
        <View style={styles.message}>
          <AppText accessibilityLiveRegion="polite">{plan.message}</AppText>
          <Button label={t('app.common.tryAgain')} pill variant="primary" onPress={plan.retry} />
        </View>
      ) : plan.status !== 'ready' ? (
        <View style={styles.busy}>
          <ActivityIndicator color={theme.accent} />
          <AppText muted>
            {t(position.status === 'ready' ? 'app.nav.planning' : 'app.map.finding')}
          </AppText>
        </View>
      ) : (
        <Animated.View entering={FadeInDown.duration(220)} style={styles.gap}>
          <ScrollView horizontal contentContainerStyle={styles.routes}>
            {plan.data.map((option, index) => (
              <Tappable
                key={index}
                accessibilityRole="button"
                accessibilityLabel={t('app.nav.routeLabel', {
                  number: index + 1,
                  duration: formatDuration(option.seconds, t),
                  distance: formatDistance(option.metres),
                })}
                accessibilityState={{ selected: index === choice }}
                onPress={() => setChoice(index)}
                style={[
                  styles.route,
                  { borderColor: index === choice ? theme.accent : theme.border },
                  index === choice && { backgroundColor: theme.surfaceMuted },
                ]}>
                <AppText variant="heading" style={{ color: theme.accent }}>
                  {formatDuration(option.seconds, t)}
                </AppText>
                <AppText variant="small" muted>
                  {formatDistance(option.metres)} ·{' '}
                  {t('app.nav.arrive', { time: arrivalTime(option.seconds) })}
                </AppText>
              </Tappable>
            ))}
          </ScrollView>
          <View style={styles.row}>
            <Button label={t('app.nav.steps')} icon="steps" pill onPress={onSteps} />
            <Button
              label={t('app.nav.start')}
              icon="navigate"
              pill
              variant="primary"
              onPress={start}
              style={styles.grow}
            />
          </View>
        </Animated.View>
      )}
    </View>
  );
}

export function TurnBanner({
  navigation,
  live,
  destination,
  topInset,
}: {
  navigation: Navigation;
  live: Live;
  destination: Destination;
  topInset: number;
}) {
  const { t } = useTranslation();
  const { route, progress, onFoot, position, bearing } = live;
  const step = route.steps[progress.next];
  const following = route.steps[progress.next + 1];
  const soon = following && step.metres < 200;

  return (
    <View style={[styles.banner, { paddingTop: topInset + space.s }]}>
      {navigation.rerouting ? (
        <Animated.View key="reroute" entering={FadeIn} style={styles.turn}>
          <ActivityIndicator size="large" color="#ffffff" />
          <AppText variant="heading" style={styles.light}>
            {t('app.nav.rerouting')}
          </AppText>
        </Animated.View>
      ) : (
        <Animated.View
          key={onFoot === null ? progress.next : 'foot'}
          entering={FadeInDown.duration(260)}
          accessibilityLiveRegion="polite"
          style={styles.turn}>
          {onFoot === null ? (
            <View style={styles.turnIcon}>
              <Icon name={maneuverIcon(step.type)} color="#ffffff" size={50} />
              {step.roundaboutExit !== undefined && (
                <AppText style={styles.exit}>{step.roundaboutExit}</AppText>
              )}
            </View>
          ) : (
            // Points at the place itself, relative to the way the map is facing.
            <View
              style={[
                styles.turnIcon,
                {
                  transform: [
                    { rotate: `${bearingBetween(position, destination.coordinates) - bearing}deg` },
                  ],
                },
              ]}>
              <Icon name="straight" color="#ffffff" size={50} />
            </View>
          )}
          <View style={styles.grow}>
            <AppText style={styles.distance}>
              {formatDistance(onFoot ?? progress.toNext)}
            </AppText>
            <AppText style={styles.instruction} numberOfLines={3}>
              {onFoot === null ? step.instruction : t('app.nav.onFoot')}
            </AppText>
          </View>
        </Animated.View>
      )}
      {soon && onFoot === null && !navigation.rerouting && (
        <Animated.View entering={FadeIn} style={styles.then}>
          <AppText variant="small" style={styles.muted}>
            {t('app.nav.then')}
          </AppText>
          <Icon name={maneuverIcon(following.type)} color={BANNER_MUTED} />
        </Animated.View>
      )}
      {navigation.signalLost && (
        <View style={styles.lost}>
          <AppText variant="small" style={styles.lostText}>
            {t('app.nav.waitingGps')}
          </AppText>
        </View>
      )}
    </View>
  );
}

export function TripBar({ live, onStop }: { live: Live; onStop: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { route, progress, onFoot } = live;
  const seconds = onFoot === null ? progress.remainingSeconds : onFoot / 1.3;
  const metres = onFoot ?? progress.remainingMetres;
  const done = Math.min(1, progress.snapped.along / (route.metres || 1));

  return (
    <View style={styles.gap}>
      <View style={styles.row}>
        <View style={styles.grow}>
          <AppText style={[styles.eta, { color: theme.accent }]}>
            {formatDuration(seconds, t)}
          </AppText>
          <AppText muted>
            {formatDistance(metres)} · {t('app.nav.arrive', { time: arrivalTime(seconds) })}
          </AppText>
        </View>
        <Tappable
          onDark
          accessibilityRole="button"
          accessibilityLabel={t('app.nav.stopNavigation')}
          onPress={onStop}
          style={styles.stop}>
          <Icon name="close" color="#ffffff" size={26} />
        </Tappable>
      </View>
      <View style={[styles.track, { backgroundColor: theme.surfaceMuted }]}>
        <View style={[styles.done, { backgroundColor: theme.primary, width: `${done * 100}%` }]} />
      </View>
    </View>
  );
}

export function ArrivalCard({
  live,
  destination,
  onDone,
}: {
  live: Live;
  destination: Destination;
  onDone: () => void;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const metres = distanceMetres(live.position, destination.coordinates);
  const { records } = useUserData();
  const visited = Boolean(destination.id && records[destination.id]?.visitedAt);
  return (
    <View style={styles.arrival}>
      <Animated.View
        entering={ZoomIn.springify()}
        style={[styles.arrivalIcon, { backgroundColor: theme.primary }]}>
        <Icon name="flag" color={theme.onPrimary} size={34} />
      </Animated.View>
      <AppText variant="title" accessibilityLiveRegion="polite">
        {t('app.nav.arrived')}
      </AppText>
      <AppText muted style={styles.centered}>
        {destination.name}
        {metres > 10 ? ` · ${t('app.explore.away', { distance: formatDistance(metres) })}` : ''}
      </AppText>
      {visited && <VisitedMark />}
      <Button
        label={t('app.common.done')}
        pill
        variant="primary"
        onPress={onDone}
        style={styles.stretch}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  preview: { gap: space.m },
  modes: { flexDirection: 'row', borderRadius: radius.pill, padding: 4 },
  mode: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.s,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  bold: { fontWeight: '700' },
  message: { gap: space.s },
  busy: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 80 },
  gap: { gap: space.m },
  routes: { gap: space.s },
  route: {
    borderWidth: 2,
    borderRadius: radius.m,
    paddingHorizontal: space.m,
    paddingVertical: space.s,
    overflow: 'hidden',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  grow: { flex: 1 },
  banner: {
    backgroundColor: BANNER,
    paddingHorizontal: space.l,
    paddingBottom: space.m,
    borderBottomLeftRadius: 26,
    borderBottomRightRadius: 26,
    gap: space.s,
  },
  turn: { flexDirection: 'row', alignItems: 'center', gap: space.l, minHeight: 80 },
  turnIcon: { width: 60, height: 60, alignItems: 'center', justifyContent: 'center' },
  exit: { position: 'absolute', color: '#ffffff', fontSize: 18, fontWeight: '800' },
  distance: { color: '#ffffff', fontSize: 34, lineHeight: 40, fontWeight: '800' },
  instruction: { color: '#ffffff', fontSize: 18, lineHeight: 24, fontWeight: '600' },
  light: { color: '#ffffff', flex: 1 },
  muted: { color: BANNER_MUTED, fontWeight: '700' },
  then: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  lost: {
    backgroundColor: '#fdefc8',
    borderRadius: radius.s,
    paddingHorizontal: space.m,
    paddingVertical: space.xs,
  },
  lostText: { color: '#5c4200', fontWeight: '700' },
  eta: { fontSize: 30, lineHeight: 36, fontWeight: '800' },
  stop: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#d62f33',
    overflow: 'hidden',
  },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  done: { height: 6, borderRadius: 3 },
  arrival: { alignItems: 'center', gap: space.s },
  arrivalIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centered: { textAlign: 'center' },
  stretch: { alignSelf: 'stretch' },
});
