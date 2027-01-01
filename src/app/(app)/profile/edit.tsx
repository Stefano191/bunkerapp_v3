import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/page';
import { StateView } from '@/components/state-view';
import type { RemoteApi } from '@/data/remote/api';
import {
  fetchUserData,
  PERSONAL_FIELDS,
  updatePersonalData,
  type PersonalData,
  type UserData,
} from '@/data/remote/profile';
import { cleanPersonalData, DELIVERY_COUNTRIES, invalidFields } from '@/data/remote/webshop';
import { useAsync } from '@/data/use-async';
import { countryLabel } from '@/domain/countries';
import { Notice, TextField } from '@/features/auth/text-field';
import { profileChanged } from '@/features/profile/revision';
import { SignedInPage } from '@/features/profile/signed-in-page';
import { space } from '@/theme';

const LABELS = {
  firstname: 'first_name',
  lastname: 'last_name',
  phone: 'phone',
  address: 'address',
  housenumber: 'housenumber',
  housenumber_ext: 'housenumber_ext',
  postalcode: 'postal_code',
  city: 'city',
} as const;

const INPUT_PROPS = {
  firstname: { autoComplete: 'given-name' },
  lastname: { autoComplete: 'family-name' },
  phone: { autoComplete: 'tel', keyboardType: 'phone-pad' },
  address: { autoComplete: 'street-address' },
  housenumber: {},
  housenumber_ext: {},
  postalcode: { autoComplete: 'postal-code', autoCapitalize: 'characters' },
  city: {},
} as const;

export default function EditProfileScreen() {
  const { t } = useTranslation();
  return (
    <SignedInPage title={t('app.profile.edit')}>{(api) => <Loader api={api} />}</SignedInPage>
  );
}

function Loader({ api }: { api: RemoteApi }) {
  const { t } = useTranslation();
  const user = useAsync('personal-data', () => fetchUserData(api));
  if (user.status === 'error') {
    return (
      <StateView
        title={t('default_notifications.error')}
        message={user.message}
        action={{ label: t('default.retry'), onPress: user.retry }}
      />
    );
  }
  if (user.status !== 'ready') return <StateView loading title={t('app.profile.loading')} />;
  return <Form api={api} user={user.data} />;
}

function Form({ api, user }: { api: RemoteApi; user: UserData }) {
  const { t, i18n } = useTranslation();
  const [values, setValues] = useState(
    () => Object.fromEntries(PERSONAL_FIELDS.map((f) => [f, user[f]])) as PersonalData,
  );
  const [submitted, setSubmitted] = useState(false);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');

  // Rules follow the web app's checkout. An address that was never filled in may stay
  // empty, but a stored value cannot be wiped or replaced by something invalid.
  const errors: Partial<PersonalData> = {};
  for (const field of invalidFields(values)) {
    const isName = field === 'firstname' || field === 'lastname';
    const untouched = values[field] === user[field];
    const neverFilled = values[field].trim() === '' && user[field].trim() === '';
    if (!isName && (untouched || neverFilled)) continue;
    errors[field] =
      field === 'firstname'
        ? t('register.errors.First name must be at least 2 characters long')
        : field === 'lastname'
          ? t('register.errors.Last name must be at least 2 characters long')
          : field === 'phone'
            ? t('app.profile.minDigits')
            : t('app.profile.fillIn');
  }

  async function save() {
    setSubmitted(true);
    if (status === 'saving' || Object.keys(errors).length > 0) return;
    setStatus('saving');
    try {
      await updatePersonalData(api, cleanPersonalData(values));
      profileChanged();
      setStatus('saved');
    } catch {
      setStatus('failed');
    }
  }

  const change = (field: keyof PersonalData, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setStatus('idle');
  };

  return (
    <Card style={styles.card}>
      {PERSONAL_FIELDS.filter((field) => field !== 'country').map((field) => (
        <TextField
          key={field}
          label={t(`webshop.webshop_popup_cart.steps.1.input.${LABELS[field]}`)}
          value={values[field]}
          onChangeText={(value) => change(field, value)}
          error={submitted ? errors[field] : undefined}
          {...INPUT_PROPS[field]}
        />
      ))}
      <AppText variant="small" muted>
        {t('webshop.webshop_popup_cart.steps.1.input.country')}
      </AppText>
      <View style={styles.countries}>
        {DELIVERY_COUNTRIES.map((country) => (
          <Button
            key={country}
            pill
            flag={country}
            label={countryLabel(country, t, i18n.language)}
            selected={values.country === country}
            onPress={() => change('country', country)}
          />
        ))}
      </View>
      {status === 'failed' && <Notice message={t('default_notifications.error')} />}
      {status === 'saved' && (
        <AppText accessibilityLiveRegion="polite">{t('default_notifications.success')}</AppText>
      )}
      <Button
        label={t('default.save')}
        variant="primary"
        pill
        disabled={status === 'saving'}
        onPress={save}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { width: '100%', maxWidth: 560, alignSelf: 'center' },
  countries: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
});
