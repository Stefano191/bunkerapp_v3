/**
 * A little explorer on foot, on a bike or in a car, seen from the side. Legs and wheels
 * keep pace with the speed; standing still, or with reduced motion, they rest.
 */
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import { useTheme } from '@/theme';

import type { RoamMode } from './roam';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const TRIM = '#c29b52';
const TYRE = '#23252a';
const RIM = '#d5d8de';
const LINE = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** Leg cycles, crank turns or wheel turns per second. */
function cadence(mode: RoamMode, speed: number) {
  if (mode === 'walk') return Math.min(1.8, 0.45 + speed * 0.5);
  if (mode === 'bike') return Math.min(1.5, 0.35 + speed * 0.16);
  return Math.min(2, 0.6 + speed * 0.08);
}

type Motion = { phase: SharedValue<number>; effort: SharedValue<number>; ink: string };

export function Traveller({
  mode,
  speed,
  size = 48,
  facing = 1,
}: {
  mode: RoamMode;
  /** Metres per second. */
  speed: number;
  size?: number;
  /** -1 turns the figure to the left. */
  facing?: 1 | -1;
}) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const moving = !reduced && speed > 0.4;
  const rate = moving ? cadence(mode, speed) : 0;
  const phase = useSharedValue(0);
  const effort = useSharedValue(0);
  const turns = useSharedValue(rate);

  const frame = useFrameCallback(({ timeSincePreviousFrame }) => {
    const seconds = Math.min(timeSincePreviousFrame ?? 16, 64) / 1000;
    phase.value = (phase.value + seconds * turns.value * 2 * Math.PI) % (200 * Math.PI);
  }, false);
  useEffect(() => {
    turns.set(rate);
    effort.set(withTiming(moving ? 1 : 0, { duration: 350 }));
    frame.setActive(moving);
  }, [rate, moving, turns, effort, frame]);

  // Cars ride on their springs.
  const bounce = useAnimatedStyle(() => ({
    transform: [
      { scaleX: facing },
      { translateY: mode === 'car' ? Math.sin(phase.value * 2) * 0.7 * effort.value : 0 },
    ],
  }));
  const motion = { phase, effort, ink: theme.accent };

  return (
    <Animated.View style={[styles.figure, { width: size, height: size }, bounce]}>
      <Svg width={size} height={size} viewBox="0 0 48 48">
        {mode === 'walk' ? (
          <Walker {...motion} />
        ) : mode === 'bike' ? (
          <Cyclist {...motion} wheel={theme.text} />
        ) : (
          <Car {...motion} glass={theme.surface} />
        )}
      </Svg>
    </Animated.View>
  );
}

/** How far the hips drop with the legs apart. */
function drop(phase: number, effort: number) {
  'worklet';
  return Math.abs(Math.sin(phase)) * 1.6 * effort;
}

/** `side` is 1 for the near leg and -1 for the far one, half a cycle behind. */
function leg(phase: number, effort: number, side: number) {
  'worklet';
  const p = side > 0 ? phase : phase + Math.PI;
  const thigh = Math.sin(p) * 0.55 * effort + 0.13 * side * (1 - effort);
  const knee = Math.max(0, Math.cos(p)) * 1.1 * effort + 0.04;
  const y = 26.5 + drop(phase, effort);
  const kx = 23 + 8.4 * Math.sin(thigh);
  const ky = y + 8.4 * Math.cos(thigh);
  const fx = kx + 8.4 * Math.sin(thigh - knee);
  const fy = ky + 8.4 * Math.cos(thigh - knee);
  return `M23 ${y}L${kx} ${ky}L${fx} ${fy}l2.6 0`;
}

/** Arms swing against the legs. */
function arm(phase: number, effort: number, side: number) {
  'worklet';
  const p = side > 0 ? phase + Math.PI : phase;
  const upper = Math.sin(p) * 0.75 * effort + 0.14 * side * (1 - effort);
  const lower = upper + 0.25 + 0.5 * effort;
  const y = 17 + drop(phase, effort);
  const ex = 24.6 + 6 * Math.sin(upper);
  const ey = y + 6 * Math.cos(upper);
  return `M24.6 ${y}L${ex} ${ey}L${ex + 5.4 * Math.sin(lower)} ${ey + 5.4 * Math.cos(lower)}`;
}

function Walker({ phase, effort, ink }: Motion) {
  const farLeg = useAnimatedProps(() => ({ d: leg(phase.value, effort.value, -1) }));
  const farArm = useAnimatedProps(() => ({ d: arm(phase.value, effort.value, -1) }));
  const nearLeg = useAnimatedProps(() => ({ d: leg(phase.value, effort.value, 1) }));
  const nearArm = useAnimatedProps(() => ({ d: arm(phase.value, effort.value, 1) }));
  const torso = useAnimatedProps(() => {
    const o = drop(phase.value, effort.value);
    return { d: `M23 ${26.5 + o}L24.8 ${17 + o}` };
  });
  const pack = useAnimatedProps(() => {
    const o = drop(phase.value, effort.value);
    return { d: `M18.6 ${15.5 + o}h3.4v10.5h-3.4q-2.4 0-2.4-2.4v-5.7q0-2.4 2.4-2.4z` };
  });
  const head = useAnimatedProps(() => ({ cy: 9 + drop(phase.value, effort.value) }));

  return (
    <>
      <AnimatedPath animatedProps={farArm} {...LINE} stroke={ink} strokeWidth={3.2} opacity={0.5} />
      <AnimatedPath animatedProps={farLeg} {...LINE} stroke={ink} strokeWidth={4} opacity={0.5} />
      <AnimatedPath animatedProps={pack} fill={TRIM} />
      <AnimatedPath animatedProps={torso} {...LINE} stroke={ink} strokeWidth={6.4} />
      <AnimatedCircle animatedProps={head} cx={26} r={4.8} fill={ink} />
      <AnimatedPath animatedProps={nearLeg} {...LINE} stroke={ink} strokeWidth={4} />
      <AnimatedPath animatedProps={nearArm} {...LINE} stroke={ink} strokeWidth={3.2} />
    </>
  );
}

function spokes(x: number, y: number, r: number, angle: number, count: number) {
  'worklet';
  let d = '';
  for (let i = 0; i < count; i++) {
    const a = angle + (i * 2 * Math.PI) / count;
    d += `M${x} ${y}L${x + Math.cos(a) * r} ${y + Math.sin(a) * r}`;
  }
  return d;
}

/** From the saddle to a pedal, with the knee bent forward. */
function pedalLeg(angle: number) {
  'worklet';
  const px = 22.5 + 3.8 * Math.cos(angle);
  const py = 34.5 + 3.8 * Math.sin(angle);
  const dx = px - 19.5;
  const dy = py - 22;
  const length = Math.sqrt(dx * dx + dy * dy);
  const bend = Math.sqrt(Math.max(0, 8.8 * 8.8 - (length * length) / 4));
  const kx = 19.5 + dx / 2 + (dy / length) * bend;
  const ky = 22 + dy / 2 - (dx / length) * bend;
  return `M19.5 22L${kx} ${ky}L${px} ${py}l2.4 0`;
}

function Cyclist({ phase, ink, wheel }: Motion & { wheel: string }) {
  const rear = useAnimatedProps(() => ({ d: spokes(10.5, 34.5, 7.4, phase.value * 1.6, 8) }));
  const front = useAnimatedProps(() => ({ d: spokes(37.5, 34.5, 7.4, phase.value * 1.6, 8) }));
  const farLeg = useAnimatedProps(() => ({ d: pedalLeg(phase.value + Math.PI) }));
  const nearLeg = useAnimatedProps(() => ({ d: pedalLeg(phase.value) }));

  return (
    <>
      <Circle cx={10.5} cy={34.5} r={8.4} fill="none" stroke={wheel} strokeWidth={2.2} />
      <Circle cx={37.5} cy={34.5} r={8.4} fill="none" stroke={wheel} strokeWidth={2.2} />
      <AnimatedPath animatedProps={rear} stroke={wheel} strokeWidth={0.9} opacity={0.6} />
      <AnimatedPath animatedProps={front} stroke={wheel} strokeWidth={0.9} opacity={0.6} />
      <AnimatedPath animatedProps={farLeg} {...LINE} stroke={ink} strokeWidth={3.4} opacity={0.5} />
      <Path
        d="M10.5 34.5H22.5L19 24Zm8.500 -10.500H31.500L22.5 34.500M30.500 20.500L37.5 34.500M28.500 20.500h4M16.500 23.500h5"
        {...LINE}
        stroke={TRIM}
        strokeWidth={2.4}
      />
      <Path d="M19.5 22L27 14.5" {...LINE} stroke={ink} strokeWidth={5.6} />
      <Circle cx={30.5} cy={9.5} r={4.5} fill={ink} />
      <Path d="M27 15L28.500 19.500L31.500 20.500" {...LINE} stroke={ink} strokeWidth={3} />
      <AnimatedPath animatedProps={nearLeg} {...LINE} stroke={ink} strokeWidth={3.4} />
    </>
  );
}

function Car({ phase, effort, ink, glass }: Motion & { glass: string }) {
  const rear = useAnimatedProps(() => ({ d: spokes(13.5, 35, 3.6, phase.value, 5) }));
  const front = useAnimatedProps(() => ({ d: spokes(35.5, 35, 3.6, phase.value, 5) }));
  const wind = useAnimatedProps(() => ({ opacity: effort.value * 0.8 }));

  return (
    <>
      <AnimatedPath
        animatedProps={wind}
        d="M0.500 20.500h8M2 25h5M1 15.500h5"
        {...LINE}
        stroke={TRIM}
        strokeWidth={1.8}
      />
      <Path
        d="M4 35v-6q0-3 3-3.500l6-1 6-8q1.200-1.500 3.200-1.500h9q2 0 3.500 1.500l6.500 7.500 3 1q2.300 0.800 2.300 3.200V35q0 1.500-1.500 1.500h-39.500q-1.500 0-1.500-1.500z"
        fill={ink}
      />
      <Path d="M17 24l4.500-6h5v6zM29 18h2.800l5 6H29z" fill={glass} />
      <Path d="M41 30h3.500" {...LINE} stroke="#ffd766" strokeWidth={2.6} />
      <Circle cx={13.5} cy={35} r={6} fill={TYRE} stroke={glass} strokeWidth={1.4} />
      <Circle cx={35.5} cy={35} r={6} fill={TYRE} stroke={glass} strokeWidth={1.4} />
      <Circle cx={13.5} cy={35} r={3.6} fill="none" stroke={RIM} strokeWidth={1} />
      <Circle cx={35.5} cy={35} r={3.6} fill="none" stroke={RIM} strokeWidth={1} />
      <AnimatedPath animatedProps={rear} stroke={RIM} strokeWidth={0.9} />
      <AnimatedPath animatedProps={front} stroke={RIM} strokeWidth={0.9} />
      <Circle cx={13.5} cy={35} r={1.2} fill={RIM} />
      <Circle cx={35.5} cy={35} r={1.2} fill={RIM} />
    </>
  );
}

const styles = StyleSheet.create({
  figure: { alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' },
});
