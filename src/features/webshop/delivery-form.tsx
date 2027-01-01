import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/app-text';
import { Banner } from '@/components/banner';
import { Button } from '@/components/button';
import { Card } from '@/components/page';
import type { RemoteApi } from '@/data/remote/api';
import {
  checkPostalCode,
  cleanPersonalData,
  DELIVERY_COUNTRIES,
  invalidFields,
  saveDeliveryData,
  savePersonalData,
  type AddressMatch,
  type PersonalData,
} from '@/data/remote/webshop';
import { countryLabel } from '@/domain/countries';
import { space } from '@/theme';

import { Field } from './field';

type Props = {
  api: RemoteApi;
  initial: PersonalData & { email: string };
  onSaved: (data: PersonalData) => void;
};

const FIELDS = [
  { key: 'firstname', label: 'first_name', autoComplete: 'given-name' },
  { key: 'lastname', label: 'last_name', autoComplete: 'family-name' },
  { key: 'phone', label: 'phone', autoComplete: 'tel' },
  { key: 'postalcode', label: 'postal_code', autoComplete: 'postal-code' },
  { key: 'housenumber', label: 'housenumber', autoComplete: 'off' },
  { key: 'housenumber_ext', label: 'housenumber_ext', autoComplete: 'off' },
  { key: 'address', label: 'address', autoComplete: 'street-address' },
  { key: 'city', label: 'city', autoComplete: 'off' },
] as const;

export function DeliveryForm({ api, initial, onSaved }: Props) {
  const { t, i18n } = useTranslation();
  const [data, setData] = useState<PersonalData>(initial);
  const [match, setMatch] = useState<AddressMatch | null>(null);
  const [matches, setMatches] = useState<AddressMatch[]>([]);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const invalid = checked ? invalidFields(data) : [];

  function edit(key: keyof PersonalData, value: string) {
    setData((current) => ({ ...current, [key]: value }));
    // A looked-up address no longer applies once any part of it is changed by hand.
    if (!['firstname', 'lastname', 'phone'].includes(key)) {
      setMatch(null);
      setMatches([]);
    }
  }

  async function lookUp() {
    setBusy(true);
    setMessage(null);
    try {
      const found = await checkPostalCode(
        api,
        data.postalcode,
        data.housenumber,
        data.housenumber_ext,
      );
      setMatches(found);
      if (!found.length) setMessage(t('app.webshop.noAddress'));
    } catch {
      setMessage(t('app.webshop.postcodeFailed'));
    }
    setBusy(false);
  }

  function choose(address: AddressMatch) {
    setData((current) => ({
      ...current,
      address: address.streetName || current.address,
      city: address.city || current.city,
      postalcode: address.postalCode || current.postalcode,
    }));
    setMatch(address);
    setMatches([]);
  }

  async function submit() {
    setChecked(true);
    setMessage(null);
    if (invalidFields(data).length) return;
    setBusy(true);
    try {
      await savePersonalData(api, data);
      // The order uses the personal data; the looked-up address is extra.
      if (match) await saveDeliveryData(api, match).catch(() => undefined);
      onSaved(cleanPersonalData(data));
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : t('app.common.somethingWrong'));
      setBusy(false);
    }
  }

  return (
    <Card style={styles.card}>
      <AppText muted>{t('webshop.webshop_popup_cart.steps.1.subtitle')}</AppText>
      <AppText variant="heading">{t('webshop.webshop_popup_cart.steps.1.input.country')}</AppText>
      <View style={styles.countries}>
        {DELIVERY_COUNTRIES.map((country) => (
          <Button
            key={country}
            pill
            flag={country}
            label={countryLabel(country, t, i18n.language)}
            selected={data.country === country}
            onPress={() => edit('country', country)}
          />
        ))}
      </View>
      {invalid.includes('country') && (
        <AppText>{t('webshop.webshop_popup_cart.steps.1.input.select_country')}</AppText>
      )}
      <Field
        label={t('webshop.webshop_popup_cart.steps.1.input.email')}
        value={initial.email}
        editable={false}
      />
      {FIELDS.map(({ key, label, autoComplete }) => (
        <Field
          key={key}
          label={t(`webshop.webshop_popup_cart.steps.1.input.${label}`)}
          value={data[key]}
          onChangeText={(value) => edit(key, value)}
          autoComplete={autoComplete}
          keyboardType={key === 'phone' ? 'phone-pad' : 'default'}
          invalid={invalid.includes(key)}
        />
      ))}
      {data.country === 'nl' && (
        <Button
          icon="search"
          label={t('app.webshop.lookUp')}
          disabled={busy || !data.postalcode.trim() || !data.housenumber.trim()}
          onPress={lookUp}
        />
      )}
      {matches.map((address, index) => {
        const label =
          address.formattedAddress.join(', ') ||
          `${address.streetName} ${address.houseNumber}${address.houseNumberAddition}, ${address.postalCode} ${address.city}`;
        return <Button key={`${index}-${label}`} label={label} onPress={() => choose(address)} />;
      })}
      {message && <Banner message={message} onDismiss={() => setMessage(null)} />}
      {invalid.length > 0 && <Banner message={t('app.webshop.checkMarked')} />}
      <Button
        variant="primary"
        pill
        label={t('webshop.webshop_popup_cart.steps.1.checkout')}
        disabled={busy}
        onPress={submit}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { width: '100%', maxWidth: 560, alignSelf: 'center' },
  countries: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
});
