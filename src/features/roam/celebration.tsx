/** A little party for a place reached. */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  FadeOutUp,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import type { NearbyHit } from '@/data/remote/api';
import { VisitedMark } from '@/features/visits/visited-mark';
import { useUserData } from '@/state/user-data';
import { radius, space, useTheme } from '@/theme';

const COLORS = ['#d6bf8c', '#3d7d67', '#f59e0b', '#9fd3bd', '#ffffff'];
const PIECES = Array.from({ length: 22 }, (_, i) => ({
  angle: (i / 22) * 2 * Math.PI,
  reach: 70 + ((i * 37) % 60),
  color: COLORS[i % COLORS.length],
}));

function Confetti({ angle, reach, color }: (typeof PIECES)[number]) {
  const flight = useSharedValue(0);
  useEffect(() => {
    flight.set(withTiming(1, { duration: 1100, easing: Easing.out(Easing.cubic) }));
  }, [flight]);
  const style = useAnimatedStyle(() => ({
    opacity: 1 - flight.value * flight.value,
    transform: [
      { translateX: Math.cos(angle) * reach * flight.value * 1.5 },
      // Rises and then falls.
      { translateY: Math.sin(angle) * reach * flight.value + 60 * flight.value * flight.value },
      { rotate: `${flight.value * 540 + angle * 90}deg` },
    ],
  }));
  return <Animated.View style={[styles.piece, { backgroundColor: color }, style]} />;
}

export function Celebration({
  place,
  onDetails,
  onClose,
}: {
  place: NearbyHit;
  onDetails: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const reduced = useReducedMotion();
  const visited = Boolean(useUserData().records[place.id]?.visitedAt);

  return (
    <Animated.View
      entering={FadeInDown.springify().damping(14)}
      exiting={FadeOutUp.duration(200)}
      accessibilityLiveRegion="assertive"
      style={[styles.card, { backgroundColor: theme.surface, boxShadow: theme.shadow }]}>
      <View style={styles.top}>
        <Animated.View
          entering={ZoomIn.delay(150).springify()}
          style={[styles.badge, { backgroundColor: theme.primary }]}>
          <Icon name="check" color={theme.onPrimary} size={30} />
        </Animated.View>
        <View style={styles.text}>
          <AppText variant="heading">{t('app.roam.arrived')}</AppText>
          <AppText muted numberOfLines={2}>
            {place.name}
          </AppText>
          {visited && <VisitedMark />}
        </View>
        <Button
          label={t('app.common.close')}
          icon="close"
          iconOnly
          pill
          small
          variant="ghost"
          onPress={onClose}
        />
      </View>
      <Button label={t('app.roam.details')} icon="info" pill onPress={onDetails} />
      {!reduced && (
        <View style={styles.burst}>
          {PIECES.map((piece, i) => (
            <Confetti key={i} {...piece} />
          ))}
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { padding: space.m, gap: space.m, borderRadius: radius.l },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  badge: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1 },
  burst: { position: 'absolute', left: 39, top: 39, pointerEvents: 'none' },
  piece: { position: 'absolute', width: 7, height: 11, borderRadius: 2 },
});
