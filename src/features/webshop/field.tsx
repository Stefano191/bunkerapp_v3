import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { AppText } from '@/components/app-text';
import { radius, space, TOUCH_TARGET, useTheme } from '@/theme';

type Props = TextInputProps & { label: string; invalid?: boolean };

export function Field({ label, invalid, style, ...props }: Props) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <AppText variant="small" muted>
        {invalid ? `${label} ⚠` : label}
      </AppText>
      <TextInput
        accessibilityLabel={label}
        aria-invalid={invalid}
        placeholderTextColor={theme.textMuted}
        {...props}
        style={[
          styles.input,
          {
            color: theme.text,
            backgroundColor: theme.background,
            borderColor: invalid ? theme.warningText : theme.border,
            borderWidth: invalid ? 2 : 1,
          },
          style,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.xs },
  input: {
    minHeight: TOUCH_TARGET,
    borderRadius: radius.m,
    paddingHorizontal: space.m,
    fontSize: 16,
  },
});
