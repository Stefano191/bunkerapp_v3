import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { AppText } from '@/components/app-text';
import { radius, space, TOUCH_TARGET, useTheme } from '@/theme';

type Props = TextInputProps & {
  label: string;
  error?: string;
};

/** Labelled text input with its validation message. */
export function TextField({ label, error, style, ...props }: Props) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <AppText variant="small" muted>
        {label}
      </AppText>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={theme.textMuted}
        {...props}
        style={[
          styles.input,
          {
            color: theme.text,
            borderColor: error ? theme.warningText : theme.border,
            backgroundColor: theme.background,
          },
          style,
        ]}
      />
      {error && <Notice message={error} />}
    </View>
  );
}

export function Notice({ message }: { message: string }) {
  const theme = useTheme();
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[styles.notice, { backgroundColor: theme.warningBackground }]}>
      <AppText variant="small" style={{ color: theme.warningText }}>
        {message}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.xs },
  input: {
    minHeight: TOUCH_TARGET,
    borderWidth: 1,
    borderRadius: radius.m,
    paddingHorizontal: space.m,
    fontSize: 16,
  },
  notice: { borderRadius: radius.s, paddingHorizontal: space.m, paddingVertical: space.s },
});
