/** Offered once your position is found: set off without a destination, in one tap. */
import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { Surface } from '@/components/surface';
import { Tappable } from '@/components/tappable';
import { tick } from '@/services/haptics';
import { useExplore } from '@/state/explore';
import { radius, space, useTheme } from '@/theme';

import type { ModeChoice } from './roam';
import { Traveller } from './traveller';

const CHOICES = [
  { value: 'detect', label: 'app.roam.detect' },
  { value: 'walk', label: 'app.nav.walk' },
  { value: 'bike', label: 'app.nav.bike' },
  { value: 'car', label: 'app.nav.car' },
] as const satisfies { value: ModeChoice; label: string }[];

export function RoamStartCard({ wide }: { wide?: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { roamOffer, dismissRoamOffer, measure, adding } = useExplore();
  if (!roamOffer || measure || adding) return null;

  const start = (choice: ModeChoice) => {
    tick();
    dismissRoamOffer();
    router.push({ pathname: '/navigate', params: { roam: choice } } as unknown as Href);
  };

  return (
    <Animated.View entering={FadeInDown.duration(260)} exiting={FadeOutDown.duration(160)}>
      <Surface style={[styles.card, wide && styles.wide]}>
        <View style={styles.header}>
          <View style={styles.title}>
            <AppText variant="heading">{t('app.roam.start')}</AppText>
            <AppText variant="small" muted>
              {t('app.roam.startHint')}
            </AppText>
          </View>
          <Button
            label={t('app.common.close')}
            icon="close"
            iconOnly
            pill
            small
            variant="ghost"
            onPress={dismissRoamOffer}
          />
        </View>
        <View style={styles.choices}>
          {CHOICES.map(({ value, label }) => {
            const auto = value === 'detect';
            return (
              <Tappable
                key={value}
                accessibilityRole="button"
                accessibilityLabel={`${t('app.roam.start')}: ${t(label)}`}
                onDark={auto}
                onPress={() => start(value)}
                style={[
                  styles.choice,
                  // Its name is the longest.
                  auto && styles.auto,
                  { backgroundColor: auto ? theme.primary : theme.surfaceMuted },
                ]}>
                <View style={styles.figure}>
                  {auto ? (
                    <Icon name="explore" color={theme.onPrimary} size={32} />
                  ) : (
                    <Traveller mode={value} speed={0} size={44} />
                  )}
                </View>
                <AppText
                  variant="small"
                  numberOfLines={1}
                  style={[styles.label, auto && { color: theme.onPrimary }]}>
                  {t(label)}
                </AppText>
              </Tappable>
            );
          })}
        </View>
      </Surface>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { padding: space.m, gap: space.s },
  wide: { width: 360 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: space.s },
  title: { flex: 1 },
  choices: { flexDirection: 'row', gap: space.s },
  choice: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: space.s,
    paddingHorizontal: 2,
    borderRadius: radius.m,
    overflow: 'hidden',
  },
  auto: { flex: 1.4 },
  figure: { height: 46, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 12, lineHeight: 16, fontWeight: '700' },
});
