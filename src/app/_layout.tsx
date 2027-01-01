import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import '../i18n';
// Defines the background location task, which must happen when the app starts.
import '@/features/navigation/location-feed';
import { useHeaderOptions } from '@/components/header';
import { StateView } from '@/components/state-view';
import { SessionProvider, useSession } from '@/state/session';
import { SettingsProvider } from '@/state/settings';
import { UserDataProvider } from '@/state/user-data';
import { useColorMode, useTheme } from '@/theme';

export default function RootLayout() {
  return (
    <SettingsProvider>
      <App />
    </SettingsProvider>
  );
}

function App() {
  const dark = useColorMode() === 'dark';
  const theme = useTheme();
  const base = dark ? DarkTheme : DefaultTheme;

  return (
    <ThemeProvider
      value={{
        ...base,
        colors: {
          ...base.colors,
          primary: theme.accent,
          background: theme.background,
          card: theme.surface,
          text: theme.text,
          border: theme.border,
        },
      }}>
      <GestureHandlerRootView style={styles.root}>
        <SafeAreaProvider>
          <SessionProvider>
            <UserDataProvider>
              {/* Mounted before the screens so that their status bar style wins. */}
              <StatusBar style={dark ? 'light' : 'dark'} />
              <Screens />
            </UserDataProvider>
          </SessionProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </ThemeProvider>
  );
}

/** The app itself is only reachable signed in; signed out there is the way to sign in. */
function Screens() {
  const { t } = useTranslation();
  const { api, ready } = useSession();
  const header = useHeaderOptions('/sign-in');

  // Waiting for the stored session keeps a link to a page from landing on sign-in.
  if (!ready) return <StateView loading title={t('app.account.loading')} />;

  return (
    <Stack screenOptions={header}>
      <Stack.Protected guard={api !== null}>
        <Stack.Screen name="(app)" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={api === null}>
        <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        <Stack.Screen name="register" />
        <Stack.Screen name="forgot-password" />
      </Stack.Protected>
    </Stack>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
