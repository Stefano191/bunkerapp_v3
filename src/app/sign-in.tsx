import { Image } from 'expo-image';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { SheetModal } from '@/components/sheet-modal';
import { SignInForm } from '@/features/auth/sign-in-form';
import { Notice } from '@/features/auth/text-field';
import { LANGUAGES, setLanguage, type LanguageCode } from '@/i18n';
import { LANGUAGE_NAMES } from '@/i18n/names';
import { useSession } from '@/state/session';
import { space, useTheme } from '@/theme';

/** The only way into the app. Settings are behind it, so the language is picked here too. */
export default function SignInScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { expired } = useSession();
  const [picking, setPicking] = useState(false);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <Stack.Screen options={{ title: t('app.common.signIn') }} />
      <KeyboardAvoidingView behavior="padding" style={styles.screen}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled">
          <View style={styles.brand}>
            <Image
              source={require('@/assets/images/logo.png')}
              style={styles.logo}
              contentFit="contain"
            />
            <AppText variant="title" style={styles.name}>
              Historical War Tracker
            </AppText>
          </View>
          <View style={styles.column}>
            {expired && <Notice message={t('app.errors.sessionExpired')} />}
            <SignInForm />
            <Button
              label={LANGUAGE_NAMES[i18n.language as LanguageCode]}
              icon="language"
              pill
              variant="ghost"
              onPress={() => setPicking(true)}
              style={styles.language}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <SheetModal
        visible={picking}
        title={t('settings.tabs.language.title')}
        onClose={() => setPicking(false)}>
        <View style={styles.languages}>
          {LANGUAGES.map((code) => (
            <Button
              key={code}
              label={LANGUAGE_NAMES[code]}
              pill
              selected={i18n.language === code}
              onPress={() => {
                setLanguage(code).catch(() => undefined);
                setPicking(false);
              }}
            />
          ))}
        </View>
      </SheetModal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.l,
    gap: space.xl,
  },
  brand: { alignItems: 'center', gap: space.m },
  logo: { width: 80, height: 83 },
  name: { textAlign: 'center' },
  column: { width: '100%', maxWidth: 440, gap: space.m },
  language: { alignSelf: 'center' },
  languages: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
});
