import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

export const PUCK_SIZE = 96;

/**
 * The position arrow. It stays still on screen while the map moves beneath it,
 * which looks smoother than a marker that jumps with every fix.
 */
export function Puck({ tilt }: { tilt: number }) {
  const pulse = useSharedValue(0);
  useEffect(() => {
    pulse.value = withRepeat(withTiming(1, { duration: 1800 }), -1, false);
  }, [pulse]);
  const ring = useAnimatedStyle(() => ({
    opacity: 0.45 * (1 - pulse.value),
    transform: [{ scale: 0.4 + pulse.value * 0.6 }],
  }));

  return (
    // Tipped back with the camera so the arrow lies flat on the road.
    <View
      style={[styles.puck, { transform: [{ perspective: 700 }, { rotateX: `${tilt * 0.7}deg` }] }]}>
      <Animated.View style={[styles.ring, ring]} />
      <View style={styles.base} />
      {/* The map turns to the direction of travel, so the arrow points up. */}
      <Svg width={68} height={68} viewBox="0 0 64 64">
        <Path
          d="M32 5 L55 55 L32 43 L9 55 Z"
          fill="#1d6fe8"
          stroke="#ffffff"
          strokeWidth={5}
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  puck: {
    width: PUCK_SIZE,
    height: PUCK_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    pointerEvents: 'none',
  },
  ring: {
    position: 'absolute',
    width: PUCK_SIZE,
    height: PUCK_SIZE,
    borderRadius: PUCK_SIZE / 2,
    backgroundColor: '#1d6fe8',
  },
  base: {
    position: 'absolute',
    width: 66,
    height: 66,
    borderRadius: 33,
    borderWidth: 2,
    borderColor: 'rgba(29,111,232,0.45)',
    backgroundColor: 'rgba(29,111,232,0.16)',
  },
});
