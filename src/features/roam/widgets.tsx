/** The drawn aids of roaming: where you are, which way to go, and what is around. */
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { AppText } from '@/components/app-text';
import { Icon } from '@/components/icon';
import { Tappable } from '@/components/tappable';
import type { NearbyHit } from '@/data/remote/api';
import { formatDistance } from '@/domain/geo';
import { LIVE_STATUS } from '@/domain/live-map';
import type { Coordinates } from '@/domain/location';
import { bearingBetween } from '@/domain/navigation';
import { useTheme } from '@/theme';

import { radarPoint, radarRange, turnBetween, type Ranked, type RoamMode } from './roam';
import { Traveller } from './traveller';

/** Turns the shortest way to an angle, rather than all the way round. */
function useTurn(degrees: number) {
  const angle = useSharedValue(degrees);
  useEffect(() => {
    const from = angle.get();
    angle.set(withTiming(from + turnBetween(from, degrees), { duration: 400 }));
  }, [degrees, angle]);
  return useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.value}deg` }] }));
}

export function Arrow({
  degrees,
  size,
  color,
}: {
  degrees: number;
  size: number;
  color: string;
}) {
  const turned = useTurn(degrees);
  return (
    <Animated.View style={turned}>
      <Icon name="navigate" color={color} size={size} filled />
    </Animated.View>
  );
}

export const PUCK_SIZE = 92;

/** Your own position: the explorer in a ring, with a pointer in the way you face. */
export function Puck({
  mode,
  speed,
  heading,
}: {
  mode: RoamMode;
  speed: number;
  /** Relative to the top of the screen. */
  heading: number;
}) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const pulse = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    pulse.set(withRepeat(withTiming(1, { duration: 2200 }), -1, false));
    return () => cancelAnimation(pulse);
  }, [pulse, reduced]);
  const ring = useAnimatedStyle(() => ({
    opacity: 0.5 * (1 - pulse.value),
    transform: [{ scale: 0.6 + pulse.value * 0.5 }],
  }));
  const pointer = useTurn(heading);
  const west = Math.sin((heading * Math.PI) / 180) < -0.2;

  return (
    <View style={styles.puck}>
      <Animated.View style={[styles.pulse, { backgroundColor: theme.primary }, ring]} />
      <Animated.View style={[styles.pointer, pointer]}>
        <Svg width={PUCK_SIZE} height={PUCK_SIZE} viewBox="0 0 92 92">
          <Path
            d="M46 3L59 21Q46 15 33 21Z"
            fill={theme.primary}
            stroke="#ffffff"
            strokeWidth={2.5}
            strokeLinejoin="round"
          />
        </Svg>
      </Animated.View>
      <View
        style={[
          styles.badge,
          {
            backgroundColor: theme.surface,
            borderColor: theme.primary,
            boxShadow: theme.shadow,
          },
        ]}>
        <Traveller mode={mode} speed={speed} size={44} facing={west ? -1 : 1} />
      </View>
    </View>
  );
}

const DOTS = 40;

/** The places around, as seen from where you stand with your heading at the top. */
export function Radar({
  size,
  position,
  heading,
  ranked,
  targetId,
  onPress,
}: {
  size: number;
  position: Coordinates;
  heading: number;
  ranked: readonly Ranked<NearbyHit>[];
  targetId: string | null;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const sweep = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    sweep.set(withRepeat(withTiming(360, { duration: 3600, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(sweep);
  }, [sweep, reduced]);
  const sweeping = useAnimatedStyle(() => ({ transform: [{ rotate: `${sweep.value}deg` }] }));
  const turned = useTurn(-heading);
  // The letter itself stays upright while its place on the rim moves round.
  const upright = useTurn(heading);

  const middle = size / 2;
  const radius = middle - 9;
  const range = radarRange(ranked.map((r) => r.metres));
  const north = radarPoint(0, 0, 1, 1);

  return (
    <Tappable
      accessibilityRole={onPress ? 'button' : 'image'}
      accessibilityLabel={`Radar, ${formatDistance(range)}`}
      disabled={!onPress}
      onPress={onPress}
      style={[
        styles.radar,
        {
          width: size,
          height: size,
          borderRadius: middle,
          backgroundColor: theme.glass,
          borderColor: theme.border,
          boxShadow: theme.shadow,
        },
      ]}>
      <Svg width={size} height={size} style={styles.layer}>
        <Circle cx={middle} cy={middle} r={radius} fill="none" stroke={theme.accent} opacity={0.5} />
        <Circle
          cx={middle}
          cy={middle}
          r={radius / 2}
          fill="none"
          stroke={theme.accent}
          opacity={0.3}
        />
        <Line
          x1={middle}
          y1={middle - radius}
          x2={middle}
          y2={middle + radius}
          stroke={theme.accent}
          opacity={0.2}
        />
        <Line
          x1={middle - radius}
          y1={middle}
          x2={middle + radius}
          y2={middle}
          stroke={theme.accent}
          opacity={0.2}
        />
      </Svg>
      {!reduced && (
        <Animated.View style={[styles.layer, sweeping]}>
          <Svg width={size} height={size}>
            <Path
              d={`M${middle} ${middle}L${middle} ${middle - radius}A${radius} ${radius} 0 0 0 ${middle - radius * 0.77} ${middle - radius * 0.64}Z`}
              fill={theme.accent}
              opacity={0.18}
            />
          </Svg>
        </Animated.View>
      )}
      <Animated.View style={[styles.layer, turned]}>
        <Svg width={size} height={size}>
          {/* The farthest first, so that the nearest are on top. */}
          {ranked
            .slice(0, DOTS)
            .reverse()
            .map(({ place, metres }) => {
              const at = radarPoint(bearingBetween(position, place.coordinates), 0, metres, range);
              const chosen = place.id === targetId;
              return (
                <Circle
                  key={place.id}
                  cx={middle + at.x * radius}
                  cy={middle + at.y * radius}
                  r={chosen ? 6 : 3.2}
                  fill={LIVE_STATUS[place.status].color}
                  stroke={chosen ? theme.text : 'none'}
                  strokeWidth={2}
                  opacity={metres > range ? 0.45 : 1}
                />
              );
            })}
        </Svg>
        <Animated.View
          style={[
            styles.north,
            { left: middle - 7, top: middle + north.y * (radius - 1) - 7 },
            upright,
          ]}>
          <AppText style={styles.letter}>N</AppText>
        </Animated.View>
      </Animated.View>
      <View style={[styles.me, { backgroundColor: theme.primary }]} />
      <View style={[styles.range, { backgroundColor: theme.surface }]}>
        <AppText style={styles.rangeText} muted>
          {formatDistance(range)}
        </AppText>
      </View>
    </Tappable>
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
  pulse: {
    position: 'absolute',
    width: PUCK_SIZE,
    height: PUCK_SIZE,
    borderRadius: PUCK_SIZE / 2,
  },
  pointer: { position: 'absolute', width: PUCK_SIZE, height: PUCK_SIZE },
  badge: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radar: { borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  layer: { position: 'absolute', top: -1, left: -1, right: -1, bottom: -1 },
  north: { position: 'absolute', width: 14, height: 14, alignItems: 'center' },
  letter: { fontSize: 11, lineHeight: 14, fontWeight: '800' },
  me: { width: 9, height: 9, borderRadius: 5, borderWidth: 1.5, borderColor: '#ffffff' },
  range: {
    position: 'absolute',
    bottom: -8,
    paddingHorizontal: 6,
    borderRadius: 8,
  },
  rangeText: { fontSize: 11, lineHeight: 15, fontWeight: '700' },
});
