/** Controls of the photo editor, which is dark in both colour schemes. */
import { useRef, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type ViewProps } from 'react-native';
import {
  GestureDetector,
  useExclusiveGestures,
  usePanGesture,
  useTapGesture,
} from 'react-native-gesture-handler';

import { AppText } from '@/components/app-text';
import { Icon, type IconName } from '@/components/icon';
import { Tappable } from '@/components/tappable';
import { tick } from '@/services/haptics';
import { DARK, radius, space } from '@/theme';

/** A round icon button, optionally with its name underneath. */
export function Action({
  icon,
  label,
  onPress,
  disabled,
  selected,
  caption,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  selected?: boolean;
  caption?: boolean;
}) {
  return (
    <Tappable
      onDark
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      aria-pressed={selected}
      disabled={disabled}
      onPress={onPress}
      style={caption ? styles.captioned : [styles.round, selected && styles.selected]}
      {...titled(label)}>
      <View style={caption && [styles.round, selected && styles.selected]}>
        <Icon name={icon} color={selected ? DARK.onPrimary : DARK.text} size={22} />
      </View>
      {caption && (
        <AppText style={styles.caption} numberOfLines={2}>
          {label}
        </AppText>
      )}
    </Tappable>
  );
}

/** Browsers show the label as a tooltip. */
const titled = (title: string) => ({ title }) as ViewProps;

export function Chip({
  label,
  selected,
  onPress,
  icon,
  children,
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
  icon?: IconName;
  children?: ReactNode;
}) {
  return (
    <Tappable
      onDark
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      aria-pressed={selected}
      onPress={onPress}
      style={[styles.chip, selected && styles.selected]}>
      {icon && <Icon name={icon} color={selected ? DARK.onPrimary : DARK.text} size={18} />}
      {children}
      <AppText variant="small" style={[styles.chipText, selected && styles.selectedText]}>
        {label}
      </AppText>
    </Tappable>
  );
}

const THUMB = 26;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * A slider sized for thumbs: drag anywhere on the track, tap to jump, tap the
 * value to reset. Ranges that cross zero fill from the middle.
 */
export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  reset = 0,
  format = String,
  onChange,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  reset?: number;
  format?: (value: number) => string;
  /** While dragging. */
  onChange: (value: number) => void;
  onCommit: (value: number) => void;
}) {
  const [width, setWidth] = useState(0);
  const latest = useRef(value);
  const origin = clamp(0, min, max);
  const snap = (next: number) => Number((Math.round(next / step) * step).toFixed(2));
  const position = (v: number) => ((v - min) / (max - min)) * Math.max(0, width - THUMB);
  const set = (x: number) => {
    const next = snap(clamp(min + ((x - THUMB / 2) / (width - THUMB)) * (max - min), min, max));
    if (next === latest.current) return;
    if (next === origin) tick();
    latest.current = next;
    onChange(next);
  };
  const commit = (next: number) => {
    latest.current = next;
    onCommit(next);
  };
  const pan = usePanGesture({
    runOnJS: true,
    activeOffsetX: [-4, 4],
    failOffsetY: [-16, 16],
    onBegin: () => {
      latest.current = value;
    },
    onActivate: (event) => set(event.x),
    onUpdate: (event) => set(event.x),
    onDeactivate: () => onCommit(latest.current),
  });
  const tap = useTapGesture({
    runOnJS: true,
    onDeactivate: (event) => {
      latest.current = value;
      set(event.x);
      onCommit(latest.current);
    },
  });
  const gesture = useExclusiveGestures(pan, tap);

  const nudge = (event: { key: string; shiftKey: boolean; preventDefault: () => void }) => {
    const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (by !== undefined) commit(snap(clamp(value + by * step * (event.shiftKey ? 10 : 1), min, max)));
    else if (event.key === 'Home') commit(reset);
    else return;
    event.preventDefault();
  };

  const from = position(Math.min(value, origin));
  const to = position(Math.max(value, origin));
  return (
    <View style={styles.slider}>
      <View style={styles.sliderHead}>
        <AppText variant="small" style={styles.sliderLabel}>
          {label}
        </AppText>
        <Tappable
          onDark
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${format(value)}`}
          hitSlop={8}
          onPress={() => commit(reset)}>
          <AppText variant="small" style={[styles.value, value !== reset && styles.changed]}>
            {format(value)}
          </AppText>
        </Tappable>
      </View>
      <GestureDetector gesture={gesture}>
        <View
          style={styles.track}
          collapsable={false}
          onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ min, max, now: value, text: format(value) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(event) =>
            commit(
              snap(
                clamp(
                  value + (event.nativeEvent.actionName === 'increment' ? step : -step) * 5,
                  min,
                  max,
                ),
              ),
            )
          }
          {...({ tabIndex: 0, onKeyDown: nudge, role: 'slider' } as unknown as ViewProps)}>
          <View style={styles.rail} />
          <View style={[styles.fill, { left: from + THUMB / 2, width: to - from }]} />
          {origin !== min && (
            <View style={[styles.origin, { left: position(origin) + THUMB / 2 - 1 }]} />
          )}
          <View style={[styles.thumb, { left: position(value) }]} />
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  captioned: { alignItems: 'center', gap: 2, width: 72, borderRadius: radius.s },
  selected: { backgroundColor: DARK.primary },
  caption: { color: DARK.textMuted, fontSize: 12, lineHeight: 15, textAlign: 'center' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.s,
    minHeight: 40,
    paddingHorizontal: space.m,
    borderRadius: radius.pill,
    backgroundColor: DARK.surfaceMuted,
    overflow: 'hidden',
  },
  chipText: { color: DARK.text, fontWeight: '600' },
  selectedText: { color: DARK.onPrimary },
  slider: { alignSelf: 'stretch' },
  sliderHead: { flexDirection: 'row', justifyContent: 'space-between', gap: space.m },
  sliderLabel: { color: DARK.textMuted },
  value: { color: DARK.textMuted, fontVariant: ['tabular-nums'], minWidth: 40, textAlign: 'right' },
  changed: { color: DARK.accent, fontWeight: '700' },
  track: {
    height: 40,
    justifyContent: 'center',
    cursor: 'pointer',
    // Browsers may scroll past a slider, but not swipe or zoom with it.
    ...(Platform.OS === 'web' && ({ touchAction: 'pan-y' } as object)),
  },
  rail: {
    position: 'absolute',
    left: THUMB / 2,
    right: THUMB / 2,
    height: 4,
    borderRadius: 2,
    backgroundColor: DARK.surfaceMuted,
  },
  fill: { position: 'absolute', height: 4, backgroundColor: DARK.accent },
  origin: {
    position: 'absolute',
    width: 2,
    height: 12,
    borderRadius: 1,
    backgroundColor: DARK.textMuted,
  },
  thumb: {
    position: 'absolute',
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: '#ffffff',
    boxShadow: '0 2px 8px rgba(0,0,0,0.5)',
  },
});
