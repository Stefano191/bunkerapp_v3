import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { space, useTheme } from '@/theme';

import { AppText } from './app-text';
import { Button } from './button';

type Props = {
  title: string;
  message?: string;
  loading?: boolean;
  action?: { label: string; onPress: () => void };
  /** Only as tall as its content, instead of filling the space. */
  inline?: boolean;
};

/** Shared layout for loading, empty, error and "not found" states. */
export function StateView({ title, message, loading, action, inline }: Props) {
  const theme = useTheme();
  return (
    <View style={[styles.container, inline && styles.inline]}>
      {loading && <ActivityIndicator size="large" color={theme.accent} />}
      <AppText variant="heading" style={styles.text}>
        {title}
      </AppText>
      {message && (
        <AppText muted style={styles.text}>
          {message}
        </AppText>
      )}
      {action && <Button variant="primary" label={action.label} onPress={action.onPress} />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xl,
    gap: space.m,
  },
  inline: { flex: 0 },
  text: { textAlign: 'center' },
});
