import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { StateView } from '@/components/state-view';
import { useAsync } from '@/data/use-async';
import { BunkerTypeInfo } from '@/features/details/bunker-type-info';
import { useSession } from '@/state/session';
import { space, useTheme } from '@/theme';

export default function BunkerTypeScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useSession();
  const types = useAsync(api ? 'types' : null, () => api!.bunkerTypes());

  if (types.status === 'loading') {
    return <StateView loading title={t('app.library.loadingDrawing')} />;
  }
  if (types.status === 'error') {
    return (
      <StateView
        title={t('app.library.drawingFailed')}
        message={types.message}
        action={{ label: t('app.common.tryAgain'), onPress: types.retry }}
      />
    );
  }
  const type = types.status === 'ready' ? types.data.find((entry) => entry.id === id) : undefined;
  if (!type) {
    return (
      <StateView
        title={t('app.library.unavailable')}
        message={t('app.library.notInLibrary')}
      />
    );
  }

  return (
    <SafeAreaView
      edges={['bottom', 'left', 'right']}
      style={[styles.screen, { backgroundColor: theme.background }]}>
      <Stack.Screen options={{ title: type.name }} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <AppText variant="title">{type.name}</AppText>
          {type.purpose && <AppText muted>{type.purpose}</AppText>}
        </View>
        <BunkerTypeInfo type={type} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space.l, gap: space.l, width: '100%', maxWidth: 760, alignSelf: 'center' },
  header: { gap: space.xs },
});
