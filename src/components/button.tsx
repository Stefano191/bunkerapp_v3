import { useEffect, useRef } from 'react';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { radius, space, TOUCH_TARGET, useTheme } from '@/theme';

import { AppText } from './app-text';
import { Flag } from './flag';
import { Icon, type IconName } from './icon';
import { Tappable } from './tappable';

const REPEAT_MS = 90;

type Props = {
  label: string;
  onPress: () => void;
  icon?: IconName;
  /** Hides the text; the label is still announced to screen readers. */
  iconOnly?: boolean;
  /** `ghost` has no background, for actions inside another control; `location` is your position. */
  variant?: 'primary' | 'secondary' | 'ghost' | 'location';
  /** Set for on/off actions; renders filled when on. */
  selected?: boolean;
  disabled?: boolean;
  /** Shows a spinner in place of the icon. */
  loading?: boolean;
  /** Fully rounded, for filter chips and floating controls. */
  pill?: boolean;
  /** A shorter control for dense groups such as filter chips. */
  small?: boolean;
  /** Coloured marker before the label, used as a map legend. */
  dot?: string;
  /** Country code whose flag is shown before the label. */
  flag?: string;
  /** Keeps firing while held; `onPress` must then not depend on the last render. */
  repeat?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({
  label,
  onPress,
  icon,
  iconOnly,
  variant = 'secondary',
  selected,
  disabled,
  loading,
  pill,
  small,
  dot,
  flag,
  repeat,
  style,
}: Props) {
  const theme = useTheme();
  const held = useRef<ReturnType<typeof setInterval>>(undefined);
  const release = () => clearInterval(held.current);
  // A button that becomes disabled while held gets no release.
  useEffect(() => release, [disabled]);
  const location = variant === 'location';
  const filled = variant === 'primary' || selected;
  const ghost = variant === 'ghost' && !selected;
  const fill = location ? theme.location : filled ? theme.primary : null;
  const color = location ? theme.onLocation : filled ? theme.onPrimary : theme.text;
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled, busy: loading }}
      aria-pressed={selected}
      disabled={disabled || loading}
      hitSlop={small ? 4 : 0}
      onDark={filled}
      onPress={onPress}
      delayLongPress={350}
      onLongPress={
        repeat
          ? () => {
              held.current = setInterval(onPress, REPEAT_MS);
            }
          : undefined
      }
      onPressOut={repeat ? release : undefined}
      style={[
        styles.button,
        small && styles.small,
        pill && styles.pill,
        iconOnly && styles.iconOnly,
        {
          backgroundColor: fill ?? (ghost ? 'transparent' : theme.surface),
          borderColor: fill ?? (ghost ? 'transparent' : theme.border),
        },
        style,
      ]}>
      {dot && <View style={[styles.dot, { backgroundColor: dot }]} />}
      {flag && <Flag code={flag} />}
      {loading ? (
        <ActivityIndicator size="small" color={color} />
      ) : (
        icon && <Icon name={icon} color={color} />
      )}
      {!iconOnly && (
        <AppText variant="small" style={[styles.label, { color }]}>
          {label}
        </AppText>
      )}
    </Tappable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: TOUCH_TARGET,
    minWidth: TOUCH_TARGET,
    maxWidth: '100%',
    paddingHorizontal: space.m,
    borderRadius: radius.m,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.s,
    // Keeps the Android ripple inside the rounded shape.
    overflow: 'hidden',
  },
  small: { minHeight: 38, minWidth: 38 },
  pill: { borderRadius: radius.pill, paddingHorizontal: space.l },
  iconOnly: { paddingHorizontal: 0 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  label: { fontWeight: '600', flexShrink: 1 },
});
