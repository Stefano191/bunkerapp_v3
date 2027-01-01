/**
 * Every page but the map, shown over it: a card on wide screens, the whole screen on
 * phones. The map stays as it was underneath.
 */
import { router } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radius, space, useTheme, WIDE_BREAKPOINT } from '@/theme';

import { Button } from './button';

type Props = {
  children: ReactNode;
  /** How many popups are underneath this one. */
  depth: number;
  /** Set when closing must stop at a screen above the map, such as roaming. */
  steps?: number;
  isFocused: () => boolean;
  /** A wider card without the title bar, for a page with its own headers (the chat). */
  bare?: boolean;
};

export function Popup({ children, depth, steps, isFocused, bare }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const wide = useWindowDimensions().width >= WIDE_BREAKPOINT;
  const close = () => (steps ? router.dismiss(steps) : router.dismissTo('/'));

  // Escape steps back, as in dialogs elsewhere.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || !isFocused()) return;
      event.preventDefault();
      if (router.canGoBack()) router.back();
      else router.dismissTo('/');
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isFocused]);

  const bar = bare ? null : (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: theme.chrome,
          paddingTop: wide ? space.xs : insets.top + space.xs,
        },
      ]}>
      {depth > 0 ? (
        <Button
          label={t('app.common.back')}
          icon="back"
          iconOnly
          pill
          small
          variant="ghost"
          onPress={() => router.back()}
        />
      ) : (
        <View />
      )}
      <Button
        label={t('app.common.close')}
        icon="close"
        iconOnly
        pill
        small
        variant="ghost"
        onPress={close}
      />
    </View>
  );

  if (!wide) {
    return (
      <View style={[styles.fill, { backgroundColor: theme.background }]}>
        {bar}
        <View style={styles.fill}>{children}</View>
      </View>
    );
  }
  return (
    <View style={[styles.fill, styles.centre, bare && styles.centreBare]}>
      {/* One shade, however many popups are stacked. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('app.common.close')}
        tabIndex={-1}
        onPress={close}
        style={[styles.shade, depth === 0 && styles.shaded]}
      />
      <Animated.View
        entering={FadeInDown.duration(180)}
        role="dialog"
        style={[
          styles.card,
          bare && styles.roomy,
          {
            backgroundColor: theme.background,
            borderColor: theme.border,
            boxShadow: theme.shadow,
          },
        ]}>
        {bar}
        <View style={styles.fill}>{children}</View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centre: { alignItems: 'center', justifyContent: 'center', padding: space.xl },
  shade: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, cursor: 'auto' },
  shaded: { backgroundColor: 'rgba(0,0,0,0.5)' },
  card: {
    width: '100%',
    maxWidth: 960,
    height: '100%',
    maxHeight: 900,
    borderRadius: radius.l,
    borderWidth: 1,
    overflow: 'hidden',
  },
  bar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: space.s,
    paddingBottom: space.xs,
  },
  centreBare: { padding: space.l },
  roomy: { maxWidth: 1360, maxHeight: 1000 },
});
