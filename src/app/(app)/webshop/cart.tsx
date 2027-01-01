import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/app-text';
import { Banner } from '@/components/banner';
import { Button } from '@/components/button';
import { Card } from '@/components/page';
import { StateView } from '@/components/state-view';
import type { RemoteApi } from '@/data/remote/api';
import {
  allInStock,
  changeCartAmount,
  formatCents,
  isRefusal,
  itemImageUrl,
  localized,
  removeFromCart,
  type CartLine,
} from '@/data/remote/webshop';
import { useCart } from '@/features/webshop/cart-store';
import { Summary } from '@/features/webshop/summary';
import { LoadError, WebshopPage } from '@/features/webshop/webshop-page';
import { space, useTheme, WIDE_BREAKPOINT } from '@/theme';

export default function CartScreen() {
  const { t } = useTranslation();
  return (
    <WebshopPage title={t('webshop.webshop_popup_cart.title')}>
      {(api) => <CartView api={api} />}
    </WebshopPage>
  );
}

function CartView({ api }: { api: RemoteApi }) {
  const { t } = useTranslation();
  const wide = useWindowDimensions().width >= WIDE_BREAKPOINT;
  const { cart, loaded, error: loadError, refresh, load } = useCart(api);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(
        isRefusal(cause)
          ? t('webshop.webshop_popup_cart.stock_too_low')
          : cause instanceof Error
            ? cause.message
            : t('app.common.somethingWrong'),
      );
    }
    setBusy(false);
  }

  const change = (action: () => Promise<unknown>) =>
    run(async () => {
      try {
        await action();
      } finally {
        // Show what the server actually holds, also after a refused change.
        await load();
      }
    });

  const order = () =>
    run(async () => {
      const fresh = await load();
      if (!fresh?.lines.length) return;
      if (!allInStock(fresh)) {
        setError(t('webshop.webshop_popup_cart.steps.0.not_all_items_in_stock'));
        return;
      }
      router.push('/webshop/checkout');
    });

  if (!loaded) {
    return loadError ? (
      <LoadError message={loadError} retry={refresh} />
    ) : (
      <StateView loading title={t('webshop.webshop_popup_cart.title')} />
    );
  }
  if (!cart?.lines.length) {
    return (
      <StateView
        title={t('webshop.webshop_popup_cart.steps.0.no_items')}
        action={{
          label: t('webshop.webshop_popup_cart.steps.0.go_shop'),
          onPress: () => router.dismissTo('/webshop'),
        }}
      />
    );
  }

  const pending = cart.paymentUrl !== null;

  return (
    <>
      {loadError && <LoadError message={loadError} retry={refresh} />}
      {error && <Banner message={error} onDismiss={() => setError(null)} />}
      {pending && cart.orderId !== null && (
        <Card>
          <AppText>{t('webshop.webshop_popup_cart.steps.3.finish_payment')}</AppText>
          <Button
            variant="primary"
            pill
            label={t('webshop.webshop_popup_cart.steps.3.open_payment_link')}
            onPress={() =>
              router.push({
                pathname: '/webshop/payment',
                params: { orderId: String(cart.orderId) },
              })
            }
          />
        </Card>
      )}
      <View style={[styles.layout, wide && styles.wide]}>
        <View style={[styles.lines, wide && styles.main]}>
          {cart.lines.map((line) => (
            <Line
              key={line.itemId}
              api={api}
              line={line}
              disabled={busy || pending}
              onChange={(type) => change(() => changeCartAmount(api, line.itemId, type))}
              onRemove={() => change(() => removeFromCart(api, line.itemId))}
            />
          ))}
        </View>
        <Card style={wide && styles.side}>
          <Summary cart={cart} />
          <Button
            variant="primary"
            pill
            label={t('webshop.webshop_popup_cart.steps.0.checkout')}
            disabled={busy || pending}
            onPress={order}
          />
          <Button
            pill
            label={t('webshop.webshop_popup_cart.steps.0.continue_shopping')}
            onPress={() => router.dismissTo('/webshop')}
          />
        </Card>
      </View>
    </>
  );
}

type LineProps = {
  api: RemoteApi;
  line: CartLine;
  disabled: boolean;
  onChange: (type: 'plus' | 'minus') => void;
  onRemove: () => void;
};

function Line({ api, line, disabled, onChange, onRemove }: LineProps) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { item } = line;
  const name = item
    ? localized(i18n.language, item.name, item.nameEn)
    : `${t('default.unknown')} (#${line.itemId})`;

  return (
    <Card style={styles.line}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={name}
        disabled={!item}
        onPress={() =>
          router.push({
            pathname: '/webshop/item/[itemId]',
            params: { itemId: String(line.itemId) },
          })
        }
        style={styles.thumb}>
        {item && (
          <Image
            source={itemImageUrl(api, item.image)}
            contentFit="contain"
            style={StyleSheet.absoluteFill}
          />
        )}
      </Pressable>
      <View style={styles.details}>
        <AppText style={styles.name}>{name}</AppText>
        <AppText muted>{formatCents(line.unitCents)}</AppText>
        {item?.stock === 0 && (
          <AppText variant="small" style={{ color: theme.warningText }}>
            {t('webshop.webshop_popup_cart.stock_too_low_warning')}
          </AppText>
        )}
        <View style={styles.amount}>
          <Button
            label={t('app.webshop.decrease')}
            icon="minus"
            iconOnly
            disabled={disabled || line.amount <= 1}
            onPress={() => onChange('minus')}
          />
          <AppText
            accessibilityLabel={`${t('webshop.webshop_popup_cart.steps.0.amount')}: ${line.amount}`}>
            {line.amount}
          </AppText>
          <Button
            label={t('app.webshop.increase')}
            icon="plus"
            iconOnly
            disabled={disabled || !item || line.amount >= item.stock}
            onPress={() => onChange('plus')}
          />
          <Button
            label={t('webshop.webshop_popup_cart.steps.0.remove')}
            icon="trash"
            iconOnly
            disabled={disabled}
            onPress={onRemove}
            style={styles.remove}
          />
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  layout: { gap: space.l },
  wide: { flexDirection: 'row', alignItems: 'flex-start' },
  lines: { gap: space.m },
  main: { flex: 2 },
  side: { flex: 1 },
  line: { flexDirection: 'row' },
  thumb: { width: 80, height: 80 },
  details: { flex: 1, gap: space.xs },
  name: { fontWeight: '600' },
  amount: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  remove: { marginLeft: 'auto' },
});
