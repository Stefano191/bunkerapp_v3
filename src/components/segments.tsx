import { StyleSheet, View } from 'react-native';

import { radius, useTheme } from '@/theme';

import { AppText } from './app-text';
import { Icon, type IconName } from './icon';
import { Tappable } from './tappable';

/** A row of equal choices, of which one is on. */
export function Segments<T extends string>({
  options,
  selected,
  onSelect,
}: {
  /** `grow` gives a longer name more room than the others. */
  options: { value: T; label: string; icon?: IconName; grow?: number }[];
  selected: string;
  onSelect: (value: T) => void;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.segments, { backgroundColor: theme.surfaceMuted }]}>
      {options.map(({ value, label, icon, grow }) => {
        const on = selected === value;
        const color = on ? theme.onPrimary : theme.text;
        return (
          <Tappable
            key={value}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ selected: on }}
            aria-pressed={on}
            hitSlop={3}
            onDark={on}
            onPress={() => onSelect(value)}
            style={[
              styles.segment,
              grow !== undefined && { flex: grow },
              on && { backgroundColor: theme.primary },
            ]}>
            {icon && <Icon name={icon} color={color} size={16} />}
            <AppText numberOfLines={1} style={[styles.text, { color }]}>
              {label}
            </AppText>
          </Tappable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  segments: { flexDirection: 'row', borderRadius: radius.m, padding: 3, gap: 2 },
  segment: {
    flex: 1,
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 4,
    borderRadius: radius.s,
    overflow: 'hidden',
  },
  text: { flexShrink: 1, fontSize: 13, lineHeight: 18, fontWeight: '600', textAlign: 'center' },
});
