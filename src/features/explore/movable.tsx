import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { useSettings } from '@/state/settings';

import {
  fromAnchor,
  placeCard,
  toAnchor,
  type Point,
  type Rect,
  type Size,
} from './place-card';

const GRAB = Platform.OS === 'web' ? ({ cursor: 'grab' } as unknown as ViewStyle) : null;
const SPRING = { damping: 26, stiffness: 260 };

/**
 * A floating card that can be dragged and remembers where it was put. It stays on
 * screen and moves aside for the obstacles. It must fill the area it may move in.
 */
export function Movable({
  area,
  obstacles,
  fallback,
  children,
}: {
  area: Size;
  obstacles: readonly Rect[];
  /** Where it goes until it has been dragged. */
  fallback: (size: Size) => Point;
  children: (handle: (content: React.ReactNode) => React.ReactNode) => React.ReactNode;
}) {
  const { settings, update } = useSettings();
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const measured = size.width > 0;
  const anchor = settings.imageryAnchor;
  const wanted = anchor ? fromAnchor(anchor, size, area) : fallback(size);
  const spot = placeCard(wanted, size, area, obstacles);

  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const from = useSharedValue<Point>({ x: 0, y: 0 });
  const shown = useSharedValue(false);

  useEffect(() => {
    if (!measured) return;
    // Appears in place, and glides there afterwards.
    x.set(shown.value ? withSpring(spot.x, SPRING) : spot.x);
    y.set(shown.value ? withSpring(spot.y, SPRING) : spot.y);
    shown.set(true);
  }, [measured, spot.x, spot.y, x, y, shown]);

  const pan = Gesture.Pan()
    .runOnJS(true)
    // Leaves taps on the buttons inside alone.
    .minDistance(6)
    .onStart(() => {
      from.set({ x: x.value, y: y.value });
    })
    .onUpdate((event) => {
      const free = placeCard(
        { x: from.value.x + event.translationX, y: from.value.y + event.translationY },
        size,
        area,
        [],
      );
      x.set(free.x);
      y.set(free.y);
    })
    .onEnd(() => {
      const next = placeCard({ x: x.value, y: y.value }, size, area, obstacles);
      x.set(withSpring(next.x, SPRING));
      y.set(withSpring(next.y, SPRING));
      update({ imageryAnchor: toAnchor(next, size, area) });
    });

  const style = useAnimatedStyle(() => ({
    opacity: shown.value ? 1 : 0,
    transform: [{ translateX: x.value }, { translateY: y.value }],
  }));

  const handle = (content: React.ReactNode) => (
    <GestureDetector gesture={pan}>
      <View style={[styles.handle, GRAB]}>{content}</View>
    </GestureDetector>
  );

  return (
    <Animated.View
      pointerEvents="box-none"
      onLayout={({ nativeEvent: { layout } }) =>
        setSize({ width: Math.round(layout.width), height: Math.round(layout.height) })
      }
      style={[styles.card, style]}>
      {children(handle)}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { position: 'absolute', top: 0, left: 0 },
  handle: { userSelect: 'none' },
});
