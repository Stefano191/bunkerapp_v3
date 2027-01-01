import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/app-text';
import { Banner } from '@/components/banner';
import { Button } from '@/components/button';
import { Card } from '@/components/page';
import { StateView } from '@/components/state-view';
import type { RemoteApi } from '@/data/remote/api';
import {
  cartTotals,
  fetchPaymentState,
  fetchPersonalData,
  formatCents,
  type PaymentState,
} from '@/data/remote/webshop';
import { useAsync } from '@/data/use-async';
import { cartStore, useCart } from '@/features/webshop/cart-store';
import { WebshopPage } from '@/features/webshop/webshop-page';
import { useTheme } from '@/theme';

const POLL_MS = 5000;

export default function PaymentScreen() {
  const { t } = useTranslation();
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const id = Number(orderId);
  return (
    <WebshopPage title={t('webshop.webshop_popup_cart.steps.3.title')}>
      {(api) =>
        Number.isInteger(id) && id > 0 ? (
          <Payment key={id} api={api} orderId={id} />
        ) : (
          <StateView
            title={t('webshop.webshop_popup_cart.steps.0.no_items')}
            action={{
              label: t('webshop.webshop_popup_cart.steps.0.go_shop'),
              onPress: () => router.dismissTo('/webshop'),
            }}
          />
        )
      }
    </WebshopPage>
  );
}

function Payment({ api, orderId }: { api: RemoteApi; orderId: number }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { cart } = useCart(api);
  const [state, setState] = useState<PaymentState>('waiting');
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (state !== 'waiting') return;
      let stopped = false;
      let timer: ReturnType<typeof setTimeout>;
      const poll = async () => {
        try {
          const next = await fetchPaymentState(api, orderId);
          if (stopped) return;
          if (next !== 'waiting') {
            setState(next);
            cartStore(api)
              .load()
              .catch(() => undefined);
            return;
          }
        } catch {
          // Try again at the next tick; the payment itself is unaffected.
        }
        if (!stopped) timer = setTimeout(poll, POLL_MS);
      };
      poll();
      return () => {
        stopped = true;
        clearTimeout(timer);
      };
    }, [api, orderId, state]),
  );

  // Never taken from route parameters, so a crafted link cannot choose the payment page.
  const remembered = cartStore(api).payment;
  const payment =
    remembered?.orderId === orderId
      ? { url: remembered.paymentUrl, totalCents: remembered.totalCents }
      : cart?.orderId === orderId && cart.paymentUrl
        ? { url: cart.paymentUrl, totalCents: cartTotals(cart).totalCents }
        : null;

  async function pay(url: string) {
    setError(null);
    try {
      await WebBrowser.openBrowserAsync(url);
    } catch {
      setError(t('app.webshop.popupBlocked'));
    }
  }

  if (state === 'paid') return <Confirmation api={api} orderId={orderId} />;
  if (state === 'failed') {
    return (
      <StateView
        title={t('app.webshop.notCompleted')}
        message={t('app.webshop.cancelled')}
        action={{
          label: t('webshop.webshop_popup_cart.title'),
          onPress: () => {
            cartStore(api).payment = null;
            router.dismissTo('/webshop/cart');
          },
        }}
      />
    );
  }

  return (
    <Card style={styles.card}>
      {error && <Banner message={error} onDismiss={() => setError(null)} />}
      {payment && (
        <>
          <AppText variant="title">
            {t('webshop.webshop_popup_cart.steps.0.total')}: {formatCents(payment.totalCents)}
          </AppText>
          <AppText>{t('webshop.webshop_popup_cart.steps.3.finish_payment')}</AppText>
          <Button
            variant="primary"
            pill
            label={`${t('webshop.webshop_popup_cart.steps.3.open_payment_link')} · ${formatCents(payment.totalCents)}`}
            onPress={() => pay(payment.url)}
          />
        </>
      )}
      <ActivityIndicator color={theme.accent} />
      <AppText muted>{t('webshop.webshop_popup_cart.steps.3.subtitle_checking')}</AppText>
    </Card>
  );
}

function Confirmation({ api, orderId }: { api: RemoteApi; orderId: number }) {
  const { t } = useTranslation();
  const person = useAsync('webshop-person', () => fetchPersonalData(api));
  const customerName =
    person.status === 'ready' ? `${person.data.firstname} ${person.data.lastname}`.trim() : '';

  return (
    <Card style={styles.card}>
      <AppText variant="title">
        {t('webshop.webshop_popup_cart.steps.3.order_confirmed.heading')}
      </AppText>
      {!!customerName && (
        <AppText>
          {t('webshop.webshop_popup_cart.steps.3.order_confirmed.greeting', { customerName })}
        </AppText>
      )}
      <AppText>{t('webshop.webshop_popup_cart.steps.3.order_confirmed.message')}</AppText>
      {/* Customer-facing order numbers carry the prefix 13. */}
      <AppText variant="heading" selectable>
        {t('webshop.webshop_popup_cart.steps.3.order_confirmed.orderNumber')} 13{orderId}
      </AppText>
      <AppText>{t('webshop.webshop_popup_cart.steps.3.order_confirmed.contact')}</AppText>
      <Button
        pill
        label={t('support.menu_items.feedback')}
        onPress={() => router.push('/support/feedback')}
      />
      <Button
        variant="primary"
        pill
        label={t('webshop.webshop_popup_cart.steps.0.continue_shopping')}
        onPress={() => router.dismissTo('/webshop')}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { width: '100%', maxWidth: 560, alignSelf: 'center' },
});
