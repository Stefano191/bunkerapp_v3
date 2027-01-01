import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, TextInput, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/page';
import { useSession } from '@/state/session';
import { radius, space, TOUCH_TARGET, useTheme } from '@/theme';

export function SignInForm() {
  const theme = useTheme();
  const { t } = useTranslation();
  const { signIn } = useSession();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const incomplete = username.trim() === '' || password === '';

  async function submit() {
    if (incomplete || busy) return;
    setBusy(true);
    setError(null);
    try {
      await signIn(username, password);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('app.auth.signInFailed'));
      setBusy(false);
    }
  }

  const input = [
    styles.input,
    { color: theme.text, borderColor: theme.border, backgroundColor: theme.background },
  ];

  return (
    <Card style={styles.card}>
      <AppText variant="heading">{t('app.auth.heading')}</AppText>
      <AppText muted>{t('app.auth.unlocks')}</AppText>
      <TextInput
        accessibilityLabel={t('app.auth.username')}
        placeholder={t('app.auth.username')}
        placeholderTextColor={theme.textMuted}
        value={username}
        onChangeText={setUsername}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        textContentType="username"
        style={input}
      />
      <TextInput
        accessibilityLabel={t('app.auth.password')}
        placeholder={t('app.auth.password')}
        placeholderTextColor={theme.textMuted}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        onSubmitEditing={submit}
        style={input}
      />
      {error && (
        <View accessibilityLiveRegion="assertive">
          <AppText style={{ color: theme.warningText, backgroundColor: theme.warningBackground }}>
            {error}
          </AppText>
        </View>
      )}
      <Button
        label={t(busy ? 'app.auth.signingIn' : 'app.common.signIn')}
        variant="primary"
        pill
        disabled={incomplete || busy}
        onPress={submit}
      />
      <View style={styles.links}>
        <Button
          label={t('login.register_button')}
          pill
          onPress={() => router.push('/register')}
        />
        <Button
          label={t('login.forgot_password_button')}
          pill
          onPress={() => router.push('/forgot-password')}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { maxWidth: 440 },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  input: {
    minHeight: TOUCH_TARGET,
    borderWidth: 1,
    borderRadius: radius.m,
    paddingHorizontal: space.m,
    fontSize: 16,
  },
});
