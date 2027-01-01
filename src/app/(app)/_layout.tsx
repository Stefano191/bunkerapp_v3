import { Stack } from 'expo-router';
import { useNavigationState } from 'expo-router/react-navigation';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { SideMenu } from '@/components/app-menu';
import { Popup } from '@/components/popup';
import { ChatProvider } from '@/features/chat/chat-provider';
import { VisitTracking } from '@/features/visits/record-visit';
import { ExploreProvider } from '@/state/explore';

/** A link straight to a page still has the map underneath it. */
export const unstable_settings = { anchor: 'index' };

/** Routes that are not shown as a popup over the map. */
const OWN_SCREEN = new Set(['index', 'navigate', 'new-location']);

function PopupScreen({
  route,
  isFocused,
  children,
}: {
  route: { key: string; name: string };
  isFocused: () => boolean;
  children: ReactNode;
}) {
  const routes = useNavigationState((state) => state.routes);
  const at = routes.findIndex((r) => r.key === route.key);
  // The map, or a screen over it such as roaming, which closing returns to.
  const base = Math.max(
    0,
    routes.findLastIndex((r, i) => i < at && OWN_SCREEN.has(r.name)),
  );
  return (
    <Popup
      bare={route.name === 'chat'}
      depth={Math.max(0, at - base - 1)}
      steps={base > 0 ? at - base : undefined}
      isFocused={isFocused}>
      {children}
    </Popup>
  );
}

/** Every route in this group requires a signed-in user (see the root layout). */
export default function SignedInLayout() {
  const { t } = useTranslation();
  // Provided here so that signing out also forgets the selection, stops guidance and
  // closes the chat connection.
  return (
    <ExploreProvider>
      <ChatProvider>
        <VisitTracking />
        <View style={styles.row}>
          <SideMenu />
          <View style={styles.fill}>
            <Stack
              screenOptions={{
                headerShown: false,
                presentation: 'transparentModal',
                animation: 'fade',
                contentStyle: styles.clear,
              }}
              screenLayout={({ children, route, navigation }) =>
                OWN_SCREEN.has(route.name) ? (
                  children
                ) : (
                  <PopupScreen route={route} isFocused={navigation.isFocused}>
                    {children}
                  </PopupScreen>
                )
              }>
              <Stack.Screen
                name="index"
                options={{ presentation: 'card', title: 'Historical War Tracker' }}
              />
              <Stack.Screen
                name="navigate"
                options={{ presentation: 'card', gestureEnabled: false }}
              />
              {/* Only leads on to the map. */}
              <Stack.Screen name="new-location" options={{ animation: 'none' }} />
              <Stack.Screen name="chat" options={{ title: t('chat.title') }} />
              <Stack.Screen name="location/[id]" options={{ title: t('app.screens.location') }} />
              <Stack.Screen name="type/[id]" options={{ title: t('app.screens.bunkerType') }} />
            </Stack>
          </View>
        </View>
      </ChatProvider>
    </ExploreProvider>
  );
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row' },
  fill: { flex: 1 },
  clear: { backgroundColor: 'transparent' },
});
