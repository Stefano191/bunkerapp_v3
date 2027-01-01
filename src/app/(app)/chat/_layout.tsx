import { Stack, usePathname } from 'expo-router';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { ListPane } from '@/features/chat/list-pane';
import { useTheme, WIDE_BREAKPOINT } from '@/theme';

export const unstable_settings = { anchor: 'index' };

/** Wide screens show the list beside the conversation; phones one at a time. */
export default function ChatLayout() {
  const theme = useTheme();
  const wide = useWindowDimensions().width >= WIDE_BREAKPOINT;
  const pathname = usePathname();
  const selected = Number(/^\/chat\/(\d+)/.exec(pathname)?.[1]) || undefined;
  return (
    <View style={[styles.row, { backgroundColor: theme.background }]}>
      {wide && (
        <View style={[styles.side, { borderRightColor: theme.border }]}>
          <ListPane selected={selected} />
        </View>
      )}
      <View style={styles.fill}>
        <Stack
          screenOptions={{
            headerShown: false,
            animation: wide ? 'none' : 'slide_from_right',
            contentStyle: { backgroundColor: theme.background },
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row' },
  fill: { flex: 1 },
  side: { width: 340, borderRightWidth: 1 },
});
