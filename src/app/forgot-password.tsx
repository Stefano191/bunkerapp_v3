import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card, Page } from '@/components/page';
import {
  AuthError,
  requestResetCode,
  setNewPassword,
  validateNewPassword,
  verifyResetCode,
} from '@/data/remote/auth';
import { Notice, TextField } from '@/features/auth/text-field';

type Step = 'account' | 'code' | 'password' | 'done';
const STEP_NUMBER = { account: 1, code: 2, password: 3 } as const;

export default function ForgotPasswordScreen() {
  const { t } = useTranslation();
  const [step, setStep] = useState<Step>('account');
  const [account, setAccount] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [passwordRepeat, setPasswordRepeat] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const title = t('forgot_password.Wachtwoord vergeten');
  const problems = submitted ? validateNewPassword(password, passwordRepeat) : {};

  const go = (next: Step) => {
    setStep(next);
    setSubmitted(false);
    setError(null);
  };

  async function run(request: () => Promise<void>, next: Step) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await request();
      go(next);
    } catch (cause) {
      setError(
        cause instanceof AuthError
          ? t(cause.key)
          : cause instanceof Error
            ? cause.message
            : t('forgot_password.errors.Something went wrong'),
      );
    } finally {
      setBusy(false);
    }
  }

  function submit() {
    setSubmitted(true);
    if (step === 'account') {
      if (account.trim().length < 3) {
        setError(t('forgot_password.errors.Username or email is too short'));
      } else run(() => requestResetCode(account), 'code');
    } else if (step === 'code') {
      if (code.trim().length !== 9) {
        setError(t('forgot_password.errors.Code moet minimaal 9 tekens bevatten'));
      } else run(() => verifyResetCode(code), 'password');
    } else if (Object.keys(validateNewPassword(password, passwordRepeat)).length === 0) {
      run(() => setNewPassword({ code, password, passwordRepeat }), 'done');
    }
  }

  return (
    <Page title={title}>
      <Stack.Screen options={{ title }} />
      <Card style={styles.card}>
        {step === 'done' ? (
          <>
            <AppText>{t('forgot_password.Wachtwoord gereset')}</AppText>
            <Button
              label={t('login.login_button')}
              variant="primary"
              pill
              onPress={() => router.dismissTo('/sign-in')}
            />
          </>
        ) : (
          <>
            {step === 'account' && (
              <TextField
                label={t('forgot_password.Vul hier je e-mail of gebruikersnaam in')}
                value={account}
                onChangeText={setAccount}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="username"
                onSubmitEditing={submit}
              />
            )}
            {step === 'code' && (
              <>
                <AppText muted>{t('forgot_password.Email is send')}</AppText>
                <TextField
                  label={t('forgot_password.Vul hier de code in die je hebt ontvangen')}
                  value={code}
                  onChangeText={setCode}
                  maxLength={9}
                  keyboardType="numbers-and-punctuation"
                  autoComplete="one-time-code"
                  autoCorrect={false}
                  onSubmitEditing={submit}
                />
              </>
            )}
            {step === 'password' && (
              <>
                <TextField
                  label={t('forgot_password.Vul hier een nieuw wachtwoord in')}
                  value={password}
                  onChangeText={setPassword}
                  error={problems.password && t(problems.password)}
                  secureTextEntry
                  autoComplete="new-password"
                  textContentType="newPassword"
                />
                <TextField
                  label={t('forgot_password.Herhaal hier je nieuwe wachtwoord')}
                  value={passwordRepeat}
                  onChangeText={setPasswordRepeat}
                  error={problems.passwordRepeat && t(problems.passwordRepeat)}
                  secureTextEntry
                  autoComplete="new-password"
                  textContentType="newPassword"
                  onSubmitEditing={submit}
                />
              </>
            )}
            {error && <Notice message={error} />}
            <Button
              label={
                step === 'password'
                  ? t('forgot_password.Voltooien')
                  : `${t('forgot_password.Volgende stap')} ${STEP_NUMBER[step]}/3`
              }
              variant="primary"
              pill
              disabled={busy}
              onPress={submit}
            />
            {step !== 'account' && (
              <Button
                label={t('default.previous')}
                pill
                disabled={busy}
                onPress={() => go(step === 'password' ? 'code' : 'account')}
              />
            )}
          </>
        )}
      </Card>
    </Page>
  );
}

const styles = StyleSheet.create({
  card: { width: '100%', maxWidth: 440, alignSelf: 'center' },
});
