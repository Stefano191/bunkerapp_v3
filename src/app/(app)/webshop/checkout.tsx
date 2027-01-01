import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/app-text';
import { Banner } from '@/components/banner';
import { Button } from '@/components/button';
import { WithFlag } from '@/components/flag';
import { Card } from '@/components/page';
import { StateView } from '@/components/state-view';
import type { RemoteApi } from '@/data/remote/api';
import {
  allInStock,
  cartTotals,
  checkout,
  fetchDeliveryTimes,
  fetchPersonalData,
  formatCents,
  localized,
  type Cart,
  type PersonalData,
} from '@/data/remote/webshop';
import { useAsync } from '@/data/use-async';
import { countryLabel } from '@/domain/countries';
import { cartStore, useCart } from '@/features/webshop/cart-store';
import { DeliveryForm } from '@/features/webshop/delivery-form';
import { Summary } from '@/features/webshop/summary';
import { LoadError, WebshopPage } from '@/features/webshop/webshop-page';

export default function CheckoutScreen() {
  const { t } = useTranslation();
  return (
    <WebshopPage title={t('webshop.webshop_popup_cart.steps.1.title')}>
      {(api) => <Checkout api={api} />}
    </WebshopPage>
  );
}

function Checkout({ api }: { api: RemoteApi }) {
  const { t } = useTranslation();
  const { cart, loaded, error, refresh } = useCart(api);
  const person = useAsync('webshop-person', () => fetchPersonalData(api));
  const [saved, setSaved] = useState<PersonalData | null>(null);
  const [editing, setEditing] = useState(true);

  if (!loaded || person.status !== 'ready') {
    if (!loaded && error) return <LoadError message={error} retry={refresh} />;
    if (person.status === 'error') {
      return <LoadError message={person.message} retry={person.retry} />;
    }
    return <StateView loading title={t('webshop.webshop_popup_cart.steps.1.title')} />;
  }
  if (!cart?.lines.length || cart.paymentUrl) {
    return (
      <StateView
        title={t(
          cart?.paymentUrl
            ? 'webshop.webshop_popup_cart.steps.3.finish_payment'
            : 'webshop.webshop_popup_cart.steps.0.no_items',
        )}
        action={{
          label: t('webshop.webshop_popup_cart.title'),
          onPress: () => router.dismissTo('/webshop/cart'),
        }}
      />
    );
  }

  const email = person.data.email;
  return editing || !saved ? (
    <DeliveryForm
      api={api}
      initial={saved ? { ...saved, email } : person.data}
      onSaved={(data) => {
        setSaved(data);
        setEditing(false);
        // The delivery price can depend on the address.
        refresh();
      }}
    />
  ) : (
    <Review api={api} cart={cart} data={saved} email={email} onBack={() => setEditing(true)} />
  );
}

type ReviewProps = {
  api: RemoteApi;
  cart: Cart;
  data: PersonalData;
  email: string;
  onBack: () => void;
};

function Review({ api, cart, data, email, onBack }: ReviewProps) {
  const { t, i18n } = useTranslation();
  const times = useAsync('webshop-delivery-times', () => fetchDeliveryTimes(api));
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // State updates are too slow to stop a double tap from ordering twice.
  const ordering = useRef(false);
  const totals = cartTotals(cart);

  async function order() {
    if (ordering.current) return;
    ordering.current = true;
    setBusy(true);
    setError(null);
    try {
      const store = cartStore(api);
      const fresh = await store.load();
      if (fresh?.paymentUrl) {
        // An earlier attempt got through: finish that payment instead of ordering again.
        router.dismissTo('/webshop/cart');
        return;
      }
      if (!fresh?.lines.length || !allInStock(fresh)) {
        setError(t('webshop.webshop_popup_cart.steps.0.not_all_items_in_stock'));
      } else if (cartTotals(fresh).totalCents !== totals.totalCents) {
        // Never order for an amount the user has not seen.
        setConfirmed(false);
        setError(t('app.webshop.cartChanged'));
      } else {
        const result = await checkout(api);
        store.payment = { ...result, totalCents: totals.totalCents };
        router.replace({
          pathname: '/webshop/payment',
          params: { orderId: String(result.orderId) },
        });
        return;
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('app.common.somethingWrong'));
      // The order may have reached the server: show its real state before any retry.
      await cartStore(api)
        .load()
        .catch(() => undefined);
    }
    ordering.current = false;
    setBusy(false);
  }

  const details = [
    ['first_name', data.firstname],
    ['last_name', data.lastname],
    ['email', email],
    ['phone', data.phone],
    ['address', data.address],
    ['housenumber', data.housenumber],
    ['housenumber_ext', data.housenumber_ext],
    ['postal_code', data.postalcode],
    ['city', data.city],
    ['country', countryLabel(data.country, t, i18n.language)],
  ] as const;

  return (
    <>
      <Card style={styles.card}>
        <AppText variant="heading">{t('webshop.webshop_popup_cart.steps.2.title')}</AppText>
        {details.map(
          ([label, value]) =>
            !!value && (
              <WithFlag key={label} code={label === 'country' ? data.country : undefined}>
                <AppText>
                  <AppText muted>
                    {t(`webshop.webshop_popup_cart.steps.1.input.${label}`)}:{' '}
                  </AppText>
                  {value}
                </AppText>
              </WithFlag>
            ),
        )}
      </Card>
      <Card style={styles.card}>
        {cart.lines.map((line) => (
          <AppText key={line.itemId}>
            {line.amount} ×{' '}
            {line.item
              ? localized(i18n.language, line.item.name, line.item.nameEn)
              : `#${line.itemId}`}{' '}
            — {formatCents(line.unitCents * line.amount)}
          </AppText>
        ))}
        <Summary cart={cart} />
      </Card>
      {times.status === 'ready' && times.data.length > 0 && (
        <Card style={styles.card}>
          <AppText variant="heading">{t('app.webshop.deliveryTimes')}</AppText>
          {times.data.map((day) => (
            <AppText key={day.date}>
              {day.date}: {day.windows.map((w) => `${w.from}–${w.to}`).join(', ')}
            </AppText>
          ))}
        </Card>
      )}
      <Card style={styles.card}>
        {error && <Banner message={error} onDismiss={() => setError(null)} />}
        <Button
          icon={confirmed ? 'visited' : undefined}
          label={t('webshop.webshop_popup_cart.steps.2.all_correct_checkbox')}
          selected={confirmed}
          onPress={() => setConfirmed(!confirmed)}
        />
        <Button
          variant="primary"
          pill
          label={`${t('webshop.webshop_popup_cart.steps.2.checkout')} · ${formatCents(totals.totalCents)}`}
          disabled={!confirmed || busy}
          onPress={order}
        />
        <Button
          pill
          label={t('webshop.webshop_popup_cart.previous_step')}
          disabled={busy}
          onPress={onBack}
        />
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  card: { width: '100%', maxWidth: 560, alignSelf: 'center' },
});
