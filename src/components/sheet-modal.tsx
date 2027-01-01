import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  FadeIn,
  SlideInDown,
  useAnimatedStyle,
  useSharedValue,
  ZoomIn,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radius, space, useTheme, WIDE_BREAKPOINT } from '@/theme';

import { AppText } from './app-text';
import { Button } from './button';
import { Icon } from './icon';

type Props = {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  /** Pinned below the scrolling content. */
  footer?: React.ReactNode;
};

/**
 * A dialog that rises from the bottom on phones and sits in the middle on wide
 * screens. The Android back button and a tap outside close it.
 */
export function SheetModal({ visible, title, onClose, children, footer }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const wide = width >= WIDE_BREAKPOINT;
  // On wide screens the dialog can be dragged out of the way by its title bar.
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const from = useSharedValue({ x: 0, y: 0 });
  useEffect(() => {
    if (!visible) {
      x.set(0);
      y.set(0);
    }
  }, [visible, x, y]);
  const drag = Gesture.Pan()
    .enabled(wide)
    .runOnJS(true)
    .activeOffsetX([-8, 8])
    .activeOffsetY([-8, 8])
    .onStart(() => {
      from.set({ x: x.get(), y: y.get() });
    })
    .onUpdate((event) => {
      // Never so far that the title bar cannot be reached again.
      const limitX = width / 2 - 80;
      const limitY = height / 2 - 60;
      const start = from.get();
      x.set(Math.max(-limitX, Math.min(limitX, start.x + event.translationX)));
      y.set(Math.max(-limitY, Math.min(limitY, start.y + event.translationY)));
    });
  const moved = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }],
  }));

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}>
      <GestureHandlerRootView style={[styles.root, wide && styles.rootWide]}>
        <Animated.View entering={FadeIn.duration(150)} style={styles.backdrop}>
          <View
            accessible
            accessibilityRole="button"
            accessibilityLabel={t('app.common.dismiss')}
            style={styles.backdrop}
            onStartShouldSetResponder={() => true}
            onResponderRelease={onClose}
            onAccessibilityTap={onClose}
          />
        </Animated.View>
        <Animated.View style={wide && moved}>
          <Animated.View
            entering={wide ? ZoomIn.duration(160) : SlideInDown.duration(260)}
            accessibilityViewIsModal
            style={[
              styles.panel,
              wide ? styles.panelWide : styles.panelNarrow,
              {
                maxHeight: height - insets.top - space.xl,
                backgroundColor: theme.surface,
                boxShadow: theme.shadow,
                paddingBottom: wide ? space.s : insets.bottom + space.s,
              },
            ]}>
            <GestureDetector gesture={drag}>
              <View style={[{ backgroundColor: theme.chrome }, wide && GRAB]}>
                {!wide && (
                  <View style={[styles.grabber, { backgroundColor: theme.onChromeMuted }]} />
                )}
                <View style={styles.header}>
                  {wide && <Icon name="grip" color={theme.onChromeMuted} size={18} />}
                  <AppText variant="heading" style={[styles.title, { color: theme.onChrome }]}>
                    {title}
                  </AppText>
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
              </View>
            </GestureDetector>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
              {children}
            </ScrollView>
            {footer && (
              <View style={[styles.footer, { borderTopColor: theme.border }]}>{footer}</View>
            )}
          </Animated.View>
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const GRAB = Platform.OS === 'web' ? ({ cursor: 'grab' } as unknown as ViewStyle) : null;

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  rootWide: { justifyContent: 'center', alignItems: 'center' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)' },
  panel: { overflow: 'hidden' },
  panelNarrow: { borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  panelWide: { width: 520, borderRadius: radius.l },
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    marginTop: space.s,
    opacity: 0.4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    paddingLeft: space.l,
    paddingRight: space.s,
    paddingVertical: space.s,
    userSelect: 'none',
  },
  title: { flex: 1 },
  content: { padding: space.l, gap: space.s },
  footer: {
    flexDirection: 'row',
    gap: space.s,
    paddingHorizontal: space.l,
    paddingTop: space.m,
    paddingBottom: space.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
