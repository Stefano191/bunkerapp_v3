import { ScrollView, StyleSheet, View, type ViewProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { radius, space, useTheme } from '@/theme';

import { AppText } from './app-text';

/** Centred, scrollable page. The popup or navigation header above covers the status bar. */
export function Page({ title, children }: { title: string; children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <SafeAreaView
      edges={['left', 'right', 'bottom']}
      style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <AppText variant="title" style={styles.title}>
          {title}
        </AppText>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Card({ style, ...props }: ViewProps) {
  const theme = useTheme();
  return (
    <View
      {...props}
      style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }, style]}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    padding: space.l,
    gap: space.l,
    width: '100%',
    maxWidth: 1040,
    alignSelf: 'center',
  },
  title: { fontSize: 32, lineHeight: 40, fontWeight: '800', letterSpacing: -0.5 },
  card: { borderRadius: radius.l, borderWidth: 1, padding: space.l, gap: space.m },
});
