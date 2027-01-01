import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StateView } from '@/components/state-view';
import { SelectionDetails } from '@/features/details/location-details';
import { useLocationRecord } from '@/features/explore/use-explore-model';
import { useTheme } from '@/theme';

export default function LocationScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const selection = useLocationRecord(id);

  if (!selection) {
    return (
      <StateView
        title={t('app.place.unavailable')}
        message={t('app.place.gone')}
        action={{ label: t('app.notFound.back'), onPress: () => router.replace('/') }}
      />
    );
  }

  return (
    <SafeAreaView
      edges={['bottom', 'left', 'right']}
      style={[styles.screen, { backgroundColor: theme.background }]}>
      {selection.status === 'ready' && (
        <Stack.Screen options={{ title: selection.location.name }} />
      )}
      <View style={styles.column}>
        <SelectionDetails selection={selection} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center' },
  column: { flex: 1, width: '100%', maxWidth: 760 },
});
