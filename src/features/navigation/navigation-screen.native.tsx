import { useKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInDown, SlideInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Icon, type IconName } from '@/components/icon';
import { SheetModal } from '@/components/sheet-modal';
import { Tappable } from '@/components/tappable';
import { formatDistance } from '@/domain/geo';
import type { TravelMode } from '@/domain/navigation';
import { useBackHandler } from '@/features/explore/use-back-handler';
import { openStyle } from '@/features/map/use-server-style';
import { useSession } from '@/state/session';
import { radius, space, useColorMode, useTheme } from '@/theme';

import { maneuverIcon } from './maneuver';
import { NavigationMap } from './navigation-map';
import { ArrivalCard, PreviewPanel, TripBar, TurnBanner } from './panels';
import { PassingCard } from './passing-card';
import { useNavigation, type Destination } from './use-navigation';
import { usePlacesOnTheWay } from './use-places-on-the-way';

function KeepAwake() {
  useKeepAwake();
  return null;
}

/** Turn-by-turn navigation from the current position to one place. */
export function NavigationScreen({
  destination,
  mode,
}: {
  destination: Destination;
  mode?: TravelMode;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const dark = useColorMode() === 'dark';
  const { api } = useSession();
  const navigation = useNavigation(destination, mode);
  const { live, plan, choice } = navigation;
  const onTheWay = usePlacesOnTheWay({
    dark,
    position: live?.position ?? navigation.origin ?? destination.coordinates,
    destination: destination.coordinates,
    mode: navigation.mode,
    live,
    muted: navigation.muted,
  });
  // The open basemap stands in when not signed in or the server's style fails.
  const mapStyle = !api || (!onTheWay.basemap && onTheWay.failed)
    ? openStyle(dark)
    : onTheWay.basemap;
  const [following, setFollowing] = useState(true);
  const [overview, setOverview] = useState(false);
  const [stepsOpen, setStepsOpen] = useState(false);
  const [bannerHeight, setBannerHeight] = useState(0);
  const [panelHeight, setPanelHeight] = useState(0);
  const driving = Boolean(live && !live.arrived);
  const routes = plan.status === 'ready' ? plan.data : [];
  const route = live?.route ?? routes[choice];
  // Sideways, the panels form a column on the left and the map keeps the rest.
  const window = useWindowDimensions();
  const landscape = window.width > window.height;
  const column = landscape ? Math.min(380, Math.round(window.width * 0.44)) : 0;
  const edge = landscape ? insets.left + space.s : 0;
  const covered = landscape ? edge + column : 0;
  const below = landscape ? insets.bottom : panelHeight;

  const recenter = () => {
    setOverview(false);
    setFollowing(true);
  };
  const stop = () => {
    recenter();
    navigation.stop();
  };
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

  // Android's back button asks before ending a journey, and returns to the map even
  // when this screen was opened by a link.
  useBackHandler(() => {
    if (!driving) leave();
    else {
      Alert.alert(t('app.nav.stopTitle'), t('app.nav.onTheWay', { name: destination.name }), [
        { text: t('app.nav.continue'), style: 'cancel' },
        { text: t('app.nav.stop'), style: 'destructive', onPress: stop },
      ]);
    }
    return true;
  });

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      {driving && <KeepAwake />}
      <StatusBar style={driving || dark ? 'light' : 'dark'} />

      {mapStyle ? (
        <NavigationMap
          mapStyle={mapStyle}
          routes={routes}
          choice={choice}
          onChoose={navigation.setChoice}
          origin={navigation.origin}
          destination={destination.coordinates}
          mode={navigation.mode}
          live={live}
          following={following}
          overview={overview}
          onPan={() => setFollowing(false)}
          insets={{
            top: landscape ? insets.top : driving ? bannerHeight : insets.top + 56,
            bottom: below,
            left: covered,
          }}
          content={onTheWay.content}
          passing={onTheWay.passing?.place.coordinates ?? null}
        />
      ) : (
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={theme.accent} />
          <AppText muted>{t('app.map.loading')}</AppText>
        </View>
      )}

      {driving && live ? (
        <Animated.View
          entering={SlideInUp.duration(320)}
          style={[styles.top, landscape && { right: undefined, width: covered }]}
          onLayout={(event) => setBannerHeight(event.nativeEvent.layout.height)}>
          <TurnBanner
            navigation={navigation}
            live={live}
            destination={destination}
            topInset={insets.top}
          />
        </Animated.View>
      ) : (
        <View style={[styles.back, { top: insets.top + space.s, left: edge || space.m }]}>
          <Button label={t('app.common.back')} icon="back" iconOnly pill onPress={leave} />
        </View>
      )}

      {driving && live && onTheWay.passing && (
        <View
          style={[
            styles.passing,
            landscape
              ? { left: covered + space.m, top: insets.top + space.s, maxWidth: 380 }
              : { left: space.m, right: space.m, top: bannerHeight + space.s },
          ]}>
          <PassingCard
            passing={onTheWay.passing}
            position={live.position}
            bearing={live.bearing}
            onDismiss={() => onTheWay.dismiss(onTheWay.passing!.place.id)}
          />
        </View>
      )}

      {driving && live && (
        <>
          <View style={[styles.side, { bottom: below + space.m }]}>
            <Round
              icon={navigation.muted ? 'mute' : 'volume'}
              label={t(navigation.muted ? 'app.nav.voiceOn' : 'app.nav.voiceOff')}
              onPress={navigation.toggleMute}
            />
            <Round
              icon={overview ? 'navigate' : 'overview'}
              label={t(overview ? 'app.nav.follow' : 'app.nav.overview')}
              onPress={() => {
                if (overview) recenter();
                else setOverview(true);
              }}
            />
            <Round icon="steps" label={t('app.nav.steps')} onPress={() => setStepsOpen(true)} />
          </View>
          {/* Raised to leave the corner free. */}
          <View
            style={[
              styles.corner,
              { bottom: below + 48, left: landscape ? covered + space.m : space.m },
            ]}>
            {(!following || overview) && (
              <Animated.View entering={FadeIn} exiting={FadeOut}>
                <Button
                  label={t('app.nav.recenter')}
                  icon="navigate"
                  pill
                  variant="primary"
                  onPress={recenter}
                />
              </Animated.View>
            )}
            {following && !overview && navigation.mode !== 'pedestrian' && (
              <View style={[styles.speed, { backgroundColor: theme.surface }]}>
                <AppText style={styles.speedValue}>{Math.round(live.speed * 3.6)}</AppText>
                <AppText variant="small" muted>
                  {t('app.nav.kmh')}
                </AppText>
              </View>
            )}
          </View>
        </>
      )}

      <Animated.View
        entering={SlideInDown.duration(320)}
        onLayout={(event) => setPanelHeight(event.nativeEvent.layout.height)}
        style={[
          styles.panel,
          {
            backgroundColor: theme.surface,
            boxShadow: theme.shadow,
            paddingBottom: insets.bottom + space.m,
          },
          landscape && {
            left: edge,
            right: undefined,
            width: column,
            bottom: insets.bottom + space.s,
            maxHeight: window.height - insets.top - insets.bottom - (driving ? bannerHeight : 64) - space.l,
            paddingBottom: space.m,
            borderRadius: radius.l,
          },
        ]}>
        <ScrollView bounces={false} style={styles.scroll}>
          {live?.arrived ? (
            <ArrivalCard live={live} destination={destination} onDone={leave} />
          ) : live ? (
            <TripBar live={live} onStop={stop} />
          ) : (
            <PreviewPanel
              navigation={navigation}
              destination={destination}
              onSteps={() => setStepsOpen(true)}
            />
          )}
        </ScrollView>
      </Animated.View>

      <SheetModal
        visible={stepsOpen}
        title={t('app.nav.steps')}
        onClose={() => setStepsOpen(false)}>
        {route?.steps.slice(live ? live.progress.next : 0).map((step) => (
          <View
            key={`${step.beginIndex}-${step.type}`}
            style={[styles.step, { borderBottomColor: theme.border }]}>
            <Icon name={maneuverIcon(step.type)} color={theme.accent} size={26} />
            <AppText style={styles.grow}>{step.instruction}</AppText>
            {step.metres > 0 && (
              <AppText variant="small" muted>
                {formatDistance(step.metres)}
              </AppText>
            )}
          </View>
        ))}
        <AppText variant="small" muted>
          {t('app.nav.obey')}
        </AppText>
      </SheetModal>
    </View>
  );
}

function Round({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.round, { backgroundColor: theme.surface, boxShadow: theme.shadow }]}>
      <Icon name={icon} color={theme.text} size={22} />
    </Tappable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.m },
  top: { position: 'absolute', top: 0, left: 0, right: 0 },
  back: { position: 'absolute', left: space.m },
  side: { position: 'absolute', right: space.m, gap: space.s },
  passing: { position: 'absolute', pointerEvents: 'box-none' },
  corner: { position: 'absolute', left: space.m, gap: space.s, alignItems: 'flex-start' },
  round: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  speed: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speedValue: { fontSize: 24, lineHeight: 26, fontWeight: '800' },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: space.l,
    borderTopLeftRadius: radius.l,
    borderTopRightRadius: radius.l,
  },
  scroll: { flexGrow: 0 },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingVertical: space.s,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  grow: { flex: 1 },
});
