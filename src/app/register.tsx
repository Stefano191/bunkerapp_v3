import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card, Page } from '@/components/page';
import {
  AuthError,
  register,
  validateRegistration,
  type Registration,
} from '@/data/remote/auth';
import { Notice, TextField } from '@/features/auth/text-field';

const EMPTY: Registration = {
  username: '',
  password: '',
  passwordRepeat: '',
  email: '',
  emailRepeat: '',
  firstName: '',
  lastName: '',
};

const password = {
  secureTextEntry: true,
  autoComplete: 'new-password',
  textContentType: 'newPassword',
} as const;
const email = {
  keyboardType: 'email-address',
  autoComplete: 'email',
  textContentType: 'emailAddress',
} as const;

const FIELDS = [
  ['username', { autoComplete: 'username-new', textContentType: 'username' }],
  ['password', password],
  ['passwordRepeat', password],
  ['email', email],
  ['emailRepeat', email],
  ['firstName', { autoComplete: 'given-name', autoCapitalize: 'words' }],
  ['lastName', { autoComplete: 'family-name', autoCapitalize: 'words' }],
] as const;

export default function RegisterScreen() {
  const { t, i18n } = useTranslation();
  const [values, setValues] = useState(EMPTY);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const problems = submitted ? validateRegistration(values) : {};
  // Several translations of these labels start with a lower-case letter.
  const label = (key: string) => {
    const text = t(key);
    return text.charAt(0).toLocaleUpperCase(i18n.language) + text.slice(1);
  };
  const title = label('register.Account aanmaken');

  async function submit() {
    setSubmitted(true);
    setError(null);
    if (busy || Object.keys(validateRegistration(values)).length > 0) return;
    setBusy(true);
    try {
      await register(values, i18n.language);
      setDone(true);
    } catch (cause) {
      setError(
        cause instanceof AuthError
          ? t(cause.key)
          : cause instanceof Error
            ? cause.message
            : t('register.errors.Something went wrong'),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page title={title}>
      <Stack.Screen options={{ title }} />
      {done ? (
        <Card style={styles.card}>
          <AppText variant="heading">{t('app.auth.created')}</AppText>
          <AppText>{t('app.auth.createdText')}</AppText>
          <Button
            label={t('login.login_button')}
            variant="primary"
            pill
            onPress={() => router.dismissTo('/sign-in')}
          />
        </Card>
      ) : (
        <Card style={styles.card}>
          {FIELDS.map(([field, props]) => (
            <TextField
              key={field}
              label={label(`register.steps.${field}`)}
              value={values[field]}
              onChangeText={(value) => setValues((current) => ({ ...current, [field]: value }))}
              error={problems[field] && t(problems[field])}
              autoCapitalize="none"
              autoCorrect={false}
              onSubmitEditing={submit}
              {...props}
            />
          ))}
          {error && <Notice message={error} />}
          <Button
            label={t('register.Registreer')}
            variant="primary"
            pill
            disabled={busy}
            onPress={submit}
          />
        </Card>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  card: { width: '100%', maxWidth: 440, alignSelf: 'center' },
});
