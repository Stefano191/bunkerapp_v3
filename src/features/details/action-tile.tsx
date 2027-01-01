import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Icon, type IconName } from '@/components/icon';
import { Tappable } from '@/components/tappable';
import { radius, space, useTheme } from '@/theme';

type Props = {
  label: string;
  icon: IconName;
  onPress: () => void;
  selected?: boolean;
  disabled?: boolean;
  primary?: boolean;
};

/** A round icon with its label underneath, for the row of actions on a place. */
export function ActionTile({ label, icon, onPress, selected, disabled, primary }: Props) {
  const theme = useTheme();
  const filled = primary || selected;
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      aria-pressed={selected}
      disabled={disabled}
      onPress={onPress}
      pressScale={0.94}
      style={styles.tile}>
      <View
        style={[styles.circle, { backgroundColor: filled ? theme.primary : theme.surfaceMuted }]}>
        <Icon
          name={icon}
          color={filled ? theme.onPrimary : theme.accent}
          filled={selected && icon === 'favourite'}
          size={22}
        />
      </View>
      <AppText variant="small" numberOfLines={2} style={styles.label}>
        {label}
      </AppText>
    </Tappable>
  );
}

const styles = StyleSheet.create({
  tile: {
    // Shares the row, so that long words in other languages are not cut in two.
    flex: 1,
    maxWidth: 104,
    alignItems: 'center',
    gap: space.xs,
    paddingVertical: space.xs,
    borderRadius: radius.m,
    overflow: 'hidden',
  },
  circle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 12, lineHeight: 15, textAlign: 'center', fontWeight: '600' },
});
