import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet } from 'react-native';

import { useTheme } from '@/theme';

import { Button } from './button';

/** Header options shared by the signed-in and signed-out screens. */
export function useHeaderOptions(fallback: Href) {
  const theme = useTheme();
  return {
    // Every page shows its own large title.
    headerTitle: '',
    headerShadowVisible: false,
    headerStyle: { backgroundColor: theme.background },
    ...(Platform.OS === 'web' && { headerLeft: () => <WebBackButton fallback={fallback} /> }),
  };
}

/** Also works when a page was opened by its address and there is nothing to go back to. */
function WebBackButton({ fallback }: { fallback: Href }) {
  const { t } = useTranslation();
  return (
    <Button
      label={t('app.common.back')}
      icon="back"
      iconOnly
      pill
      style={styles.back}
      onPress={() => (router.canGoBack() ? router.back() : router.replace(fallback))}
    />
  );
}

const styles = StyleSheet.create({ back: { borderWidth: 0, marginLeft: 12 } });
