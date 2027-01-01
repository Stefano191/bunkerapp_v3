import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/app-text';
import { cartTotals, formatCents, type Cart } from '@/data/remote/webshop';
import { space } from '@/theme';

export function Summary({ cart }: { cart: Cart }) {
  const { t } = useTranslation();
  const totals = cartTotals(cart);
  const rows = [
    [t('webshop.webshop_popup_cart.steps.0.number_of_items'), String(totals.count)],
    [t('webshop.webshop_popup_cart.steps.0.subtotal'), formatCents(totals.subtotalCents)],
    [t('webshop.webshop_popup_cart.steps.0.shipment'), formatCents(totals.shippingCents)],
  ];
  return (
    <View style={styles.summary}>
      {rows.map(([label, value]) => (
        <View key={label} style={styles.row}>
          <AppText muted>{label}</AppText>
          <AppText>{value}</AppText>
        </View>
      ))}
      <View style={styles.row}>
        <AppText variant="heading">{t('webshop.webshop_popup_cart.steps.0.total')}</AppText>
        <AppText variant="heading">{formatCents(totals.totalCents)}</AppText>
      </View>
      <AppText variant="small" muted>
        {t('webshop.webshop_popup_cart.steps.0.shipment_time')}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { gap: space.s },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: space.m },
});
