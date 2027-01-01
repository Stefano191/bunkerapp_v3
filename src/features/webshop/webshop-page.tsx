import { router, Stack } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Banner } from '@/components/banner';
import { Button } from '@/components/button';
import { Page } from '@/components/page';
import type { RemoteApi } from '@/data/remote/api';
import { cartTotals } from '@/data/remote/webshop';
import { useSession } from '@/state/session';

import { useCart } from './cart-store';

type Props = { title: string; children: (api: RemoteApi) => ReactNode };

/** Frame for webshop screens. */
export function WebshopPage({ title, children }: Props) {
  const { api } = useSession();
  return (
    <Page title={title}>
      <Stack.Screen options={{ title }} />
      {api && children(api)}
    </Page>
  );
}

export function CartLink({ api }: { api: RemoteApi }) {
  const { t } = useTranslation();
  const { cart } = useCart(api);
  const count = cart ? cartTotals(cart).count : 0;
  return (
    <View style={styles.cart}>
      <Button
        icon="cart"
        pill
        label={`${t('webshop.webshop_popup_cart.title')}${count ? ` (${count})` : ''}`}
        selected={count > 0}
        onPress={() => router.push('/webshop/cart')}
      />
    </View>
  );
}

export function LoadError({ message, retry }: { message: string; retry: () => void }) {
  const { t } = useTranslation();
  return <Banner message={message} action={{ label: t('default.retry'), onPress: retry }} />;
}

const styles = StyleSheet.create({ cart: { alignItems: 'flex-end' } });
