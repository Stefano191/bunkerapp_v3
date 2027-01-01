/** The place headed for, with what can be done with it. Swiping it skips or goes back. */
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Linking, Platform, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeInLeft, FadeInRight } from 'react-native-reanimated';
import { useState } from 'react';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { WithFlag } from '@/components/flag';
import { Icon } from '@/components/icon';
import { Tappable } from '@/components/tappable';
import { useThumbnails } from '@/data/use-thumbnails';
import { formatDistance } from '@/domain/geo';
import { LIVE_STATUS } from '@/domain/live-map';
import { space, useTheme } from '@/theme';

import type { Roaming } from './use-roaming';
import { Arrow } from './widgets';

const SWIPE = 60;

export function TargetCard({
  roaming,
  onDetails,
  onNavigate,
  onList,
}: {
  roaming: Roaming;
  onDetails: (id: string) => void;
  onNavigate: () => void;
  /** Shows the list of places coming up; left out where it is always in view. */
  onList?: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { target, metres, relative, pinned, live, problem } = roaming;
  const photo = useThumbnails(target ? [target.id] : [])(target?.id ?? '');
  // The card slides in from the side it is coming from.
  const [back, setBack] = useState(false);
  const next = () => {
    setBack(false);
    roaming.next();
  };
  const previous = () => {
    if (!roaming.canGoBack) return;
    setBack(true);
    roaming.previous();
  };
  const swipe = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-16, 16])
    .failOffsetY([-16, 16])
    .onEnd((event) => {
      if (event.translationX < -SWIPE) next();
      else if (event.translationX > SWIPE) previous();
    });

  if (problem) {
    const denied = problem.status === 'denied';
    const settings = denied && !problem.canAskAgain && Platform.OS !== 'web';
    return (
      <View style={styles.message}>
        <AppText accessibilityLiveRegion="polite">
          {t(
            denied
              ? 'app.nav.permission'
              : problem.status === 'unavailable' && problem.reason === 'services-off'
                ? 'app.map.servicesOff'
                : 'app.nav.noFix',
          )}
        </AppText>
        <Button
          label={t(settings ? 'app.common.settings' : 'app.common.tryAgain')}
          pill
          variant="primary"
          onPress={settings ? () => Linking.openSettings() : roaming.retry}
        />
      </View>
    );
  }
  if (!live || roaming.searching) {
    return (
      <View style={styles.busy}>
        <ActivityIndicator color={theme.accent} />
        <AppText muted>{t(live ? 'app.roam.searching' : 'app.map.finding')}</AppText>
      </View>
    );
  }
  if (!target || metres === null) {
    return (
      <View style={styles.message} accessibilityLiveRegion="polite">
        <AppText variant="heading">
          {t(roaming.placesFailed ? 'app.list.searchFailed' : 'app.roam.none')}
        </AppText>
        {!roaming.placesFailed && <AppText muted>{t('app.roam.noneHint')}</AppText>}
        {roaming.placesFailed ? (
          <Button label={t('app.common.tryAgain')} pill variant="primary" onPress={roaming.retry} />
        ) : (
          roaming.canGoBack && (
            <Button label={t('app.roam.previous')} icon="previous" pill onPress={previous} />
          )
        )}
      </View>
    );
  }

  const color = LIVE_STATUS[target.status].color;
  const distance = formatDistance(metres);

  return (
    <GestureDetector gesture={swipe}>
      <View style={styles.card} collapsable={false}>
        <Animated.View key={target.id} entering={(back ? FadeInLeft : FadeInRight).duration(240)}>
          <Tappable
            accessibilityRole="button"
            accessibilityLabel={`${target.name}, ${distance}. ${t('app.roam.details')}`}
            pressScale={0.99}
            onPress={() => onDetails(target.id)}
            style={styles.head}>
            <View style={[styles.photoFrame, { backgroundColor: color }]}>
              {photo ? (
                <Image source={photo} contentFit="cover" transition={200} style={styles.photo} />
              ) : (
                <Icon name="pin" color="#ffffff" size={28} />
              )}
            </View>
            <View style={styles.text}>
              <View style={styles.label}>
                {pinned && <Icon name="pin" color={theme.accent} size={14} filled />}
                <AppText variant="small" style={[styles.bold, { color: theme.accent }]}>
                  {t(pinned ? 'app.roam.pinned' : 'app.roam.nearest')}
                </AppText>
                {roaming.targetVisited && (
                  <Icon name="visited" color={theme.accent} size={14} />
                )}
              </View>
              <AppText style={styles.name} numberOfLines={2}>
                {target.name}
              </AppText>
              <View style={styles.label}>
                <View style={[styles.dot, { backgroundColor: color }]} />
                <View style={styles.shrink}>
                  <WithFlag place={target.place} size={14}>
                    <AppText variant="small" muted numberOfLines={1}>
                      {[t(`app.status.${target.status}`), target.place].filter(Boolean).join(' · ')}
                    </AppText>
                  </WithFlag>
                </View>
              </View>
            </View>
            <View style={styles.way}>
              <View style={[styles.dial, { backgroundColor: theme.surfaceMuted }]}>
                <Arrow degrees={relative} size={30} color={theme.accent} />
              </View>
              <AppText style={styles.distance} numberOfLines={1}>
                {distance}
              </AppText>
            </View>
          </Tappable>
        </Animated.View>

        <View style={styles.actions}>
          <Button
            label={t('app.roam.previous')}
            icon="previous"
            iconOnly
            pill
            disabled={!roaming.canGoBack}
            onPress={previous}
          />
          <Button
            label={t(pinned ? 'app.roam.unpin' : 'app.roam.pin')}
            icon="pin"
            iconOnly
            pill
            selected={pinned}
            onPress={roaming.togglePin}
          />
          <Button
            label={t('app.actions.navigate')}
            icon="navigate"
            pill
            variant="primary"
            onPress={onNavigate}
            style={styles.navigate}
          />
          {onList && (
            <Button label={t('app.roam.upcoming')} icon="list" iconOnly pill onPress={onList} />
          )}
          <Button label={t('app.roam.next')} icon="chevron" iconOnly pill onPress={next} />
        </View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.m },
  message: { gap: space.m, alignItems: 'flex-start' },
  busy: {
    minHeight: 80,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.m,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  photoFrame: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  // Inset, so the status colour stays visible as a ring.
  photo: { width: 64, height: 64, borderRadius: 32 },
  text: { flex: 1, gap: 2 },
  label: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  bold: { fontWeight: '700' },
  name: { fontWeight: '800', fontSize: 17, lineHeight: 22 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  shrink: { flexShrink: 1 },
  way: { alignItems: 'center', minWidth: 72, gap: 2 },
  dial: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  distance: { fontWeight: '800', fontSize: 17, lineHeight: 22 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  navigate: { flex: 1, paddingHorizontal: space.s },
});
