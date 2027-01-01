import { router, type Href } from 'expo-router';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { toLiveId } from '@/data/remote/mappers';
import { radius, space, TOUCH_TARGET, useTheme } from '@/theme';

export { SignedInPage } from '@/features/profile/signed-in-page';

// Cast because generated route types only refresh when the app is exported or served.
export const goTo = (path: string) => router.push(path as Href);
export const openLocation = (locationId: number) => goTo(`/location/${toLiveId(locationId)}`);

export function TextField({
  label,
  error,
  multiline,
  style,
  ...props
}: TextInputProps & { label: string; error?: string }) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <AppText variant="small" muted>
        {label}
      </AppText>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={theme.textMuted}
        multiline={multiline}
        {...props}
        style={[
          styles.input,
          multiline && styles.multiline,
          { color: theme.text, borderColor: theme.border, backgroundColor: theme.surfaceMuted },
          style,
        ]}
      />
      {error && (
        <AppText variant="small" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      )}
    </View>
  );
}

export function Chips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.chips}>
      {options.map((option) => (
        <Button
          key={option.value}
          pill
          label={option.label}
          selected={value === option.value}
          onPress={() => onChange(option.value)}
        />
      ))}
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
    paddingVertical: space.s,
    fontSize: 16,
  },
  multiline: { minHeight: 120, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
});
