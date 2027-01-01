import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { space, TOUCH_TARGET, useTheme } from '@/theme';

type Props = {
  label: string;
  description?: string;
  value: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
};

/** An on/off setting; the whole row is the touch target. */
export function ToggleRow({ label, description, value, disabled, onChange }: Props) {
  const theme = useTheme();
  return (
    <Pressable
      role="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      aria-checked={value}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={({ pressed }) => [styles.row, { opacity: disabled ? 0.5 : pressed ? 0.7 : 1 }]}>
      <View style={styles.text}>
        <AppText>{label}</AppText>
        {description && (
          <AppText variant="small" muted>
            {description}
          </AppText>
        )}
      </View>
      <View
        style={[
          styles.track,
          {
            backgroundColor: value ? theme.primary : theme.surfaceMuted,
            borderColor: value ? theme.primary : theme.textMuted,
          },
          value && styles.trackOn,
        ]}>
        <View
          style={[styles.knob, { backgroundColor: value ? theme.onPrimary : theme.textMuted }]}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: TOUCH_TARGET, flexDirection: 'row', alignItems: 'center', gap: space.m },
  text: { flex: 1 },
  track: {
    width: 52,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    padding: 2,
    flexDirection: 'row',
  },
  trackOn: { justifyContent: 'flex-end' },
  knob: { width: 24, height: 24, borderRadius: 12 },
});
