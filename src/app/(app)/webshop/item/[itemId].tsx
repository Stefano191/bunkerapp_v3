import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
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
  addToCart,
  fetchItems,
  formatCents,
  isRefusal,
  itemImageUrl,
  localized,
  type Item,
} from '@/data/remote/webshop';
import { useAsync } from '@/data/use-async';
import { usePhotoViewer } from '@/features/photos/viewer';
import { useCart } from '@/features/webshop/cart-store';
import { CartLink, LoadError, WebshopPage } from '@/features/webshop/webshop-page';
import { radius, space, useTheme, WIDE_BREAKPOINT } from '@/theme';

export default function ItemScreen() {
  const { t } = useTranslation();
  const { itemId } = useLocalSearchParams<{ itemId: string }>();
  return (
    <WebshopPage title={t('webshop.webshop_popup_items.title_all')}>
      {(api) => <Detail key={itemId} api={api} itemId={Number(itemId)} />}
    </WebshopPage>
  );
}

function Detail({ api, itemId }: { api: RemoteApi; itemId: number }) {
  const { t } = useTranslation();
  const items = useAsync('webshop-items', () => fetchItems(api));

  if (items.status === 'error') {
    return (
      <StateView
        title={t('webshop.webshop_popup_items.no_data')}
        message={items.message}
        action={{ label: t('default.retry'), onPress: items.retry }}
      />
    );
  }
  if (items.status !== 'ready') {
    return <StateView loading title={t('webshop.webshop_popup_items.title_all')} />;
  }
  const item = items.data.find((candidate) => candidate.id === itemId);
  if (!item) return <StateView title={t('webshop.webshop_popup_items.no_data')} />;
  return <ItemView api={api} item={item} />;
}

function ItemView({ api, item }: { api: RemoteApi; item: Item }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const wide = useWindowDimensions().width >= WIDE_BREAKPOINT;
  const { cart, loaded, error: cartError, refresh, load } = useCart(api);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [show, viewer] = usePhotoViewer();
  const name = localized(i18n.language, item.name, item.nameEn);
  const description = localized(i18n.language, item.description, item.descriptionEn);
  const picture = itemImageUrl(api, item.image);
  const inCart = cart?.lines.find((line) => line.itemId === item.id);

  async function add() {
    setAdding(true);
    setError(null);
    try {
      await addToCart(api, item.id);
      const fresh = await load();
      if (fresh?.lines.some((line) => line.itemId === item.id)) {
        router.push('/webshop/cart');
      } else {
        setError(t('webshop.webshop_popup_items.item.add_to_cart_stock_error'));
      }
    } catch (cause) {
      setError(
        isRefusal(cause)
          ? t('webshop.webshop_popup_items.item.add_to_cart_stock_error')
          : cause instanceof Error
            ? cause.message
            : t('app.common.somethingWrong'),
      );
    }
    setAdding(false);
  }

  const label = inCart
    ? t('webshop.webshop_popup_items.item.already_in_cart', { amount: inCart.amount })
    : item.stock === 0
      ? t('webshop.webshop_popup_cart.stock_too_low_warning')
      : adding
        ? t('webshop.webshop_popup_items.item.adding_to_cart')
        : t('webshop.webshop_popup_items.item.add_to_cart');

  return (
    <>
      <CartLink api={api} />
      {cartError && <LoadError message={cartError} retry={refresh} />}
      {error && <Banner message={error} onDismiss={() => setError(null)} />}
      <View style={[styles.layout, wide && styles.wide]}>
        <Pressable
          accessibilityRole="imagebutton"
          accessibilityLabel={t('app.webshop.enlarge', { name })}
          disabled={!picture}
          onPress={() => picture && show([{ key: String(item.id), uri: picture, caption: name }])}
          style={[styles.picture, wide && styles.column, { backgroundColor: theme.surface }]}>
          <Image source={picture} contentFit="contain" style={StyleSheet.absoluteFill} />
        </Pressable>
        <Card style={wide && styles.column}>
          <AppText variant="heading">{name}</AppText>
          <AppText variant="title">{formatCents(item.priceCents)}</AppText>
          {!!item.war && (
            <AppText muted>
              {t('default.war')}: {t(`default.wars.${item.war}`, { defaultValue: item.war })}
            </AppText>
          )}
          {!!description && <AppText selectable>{description}</AppText>}
          <Button
            icon="cart"
            variant="primary"
            pill
            label={label}
            disabled={!inCart && (adding || !loaded || item.stock === 0)}
            onPress={inCart ? () => router.push('/webshop/cart') : add}
          />
        </Card>
      </View>
      {viewer}
    </>
  );
}

const styles = StyleSheet.create({
  layout: { gap: space.l },
  wide: { flexDirection: 'row', alignItems: 'flex-start' },
  column: { flex: 1 },
  picture: { aspectRatio: 1, borderRadius: radius.l, overflow: 'hidden' },
});
