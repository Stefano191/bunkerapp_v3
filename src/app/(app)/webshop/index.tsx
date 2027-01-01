import { router } from 'expo-router';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Icon, type IconName } from '@/components/icon';
import { Card } from '@/components/page';
import { StateView } from '@/components/state-view';
import type { RemoteApi } from '@/data/remote/api';
import { fetchCategories, localized } from '@/data/remote/webshop';
import { useAsync } from '@/data/use-async';
import { CartLink, WebshopPage } from '@/features/webshop/webshop-page';
import { space, useTheme, WIDE_BREAKPOINT } from '@/theme';

const CATEGORY_ICONS: Record<string, IconName> = { faBook: 'library' };

export default function WebshopScreen() {
  const { t } = useTranslation();
  return (
    <WebshopPage title={t('webshop.webshop_popup_items.title_all')}>
      {(api) => <Categories api={api} />}
    </WebshopPage>
  );
}

function Categories({ api }: { api: RemoteApi }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const wide = useWindowDimensions().width >= WIDE_BREAKPOINT;
  const categories = useAsync('webshop-categories', () => fetchCategories(api));

  return (
    <>
      <CartLink api={api} />
      <Button
        icon="search"
        label={t('webshop.webshop_popup_items.filters.search_placeholder')}
        onPress={() =>
          router.push({
            pathname: '/webshop/category/[categoryId]',
            params: { categoryId: 'all' },
          })
        }
      />
      {categories.status === 'error' ? (
        <StateView
          title={t('webshop.webshop_popup_category.no_data')}
          message={categories.message}
          action={{ label: t('default.retry'), onPress: categories.retry }}
        />
      ) : categories.status !== 'ready' ? (
        <StateView loading title={t('webshop.webshop_popup_items.title_all')} />
      ) : categories.data.length === 0 ? (
        <StateView
          title={t('webshop.webshop_popup_category.no_data')}
          action={{ label: t('default.retry'), onPress: categories.retry }}
        />
      ) : (
        <View style={styles.grid}>
          {categories.data.map((category) => {
            const name = localized(i18n.language, category.name, category.nameEn);
            const description = localized(
              i18n.language,
              category.description,
              category.descriptionEn,
            );
            return (
              <Pressable
                key={category.id}
                accessibilityRole="button"
                accessibilityLabel={name}
                onPress={() =>
                  router.push({
                    pathname: '/webshop/category/[categoryId]',
                    params: { categoryId: String(category.id) },
                  })
                }
                style={({ pressed }) => [
                  styles.cell,
                  wide && styles.half,
                  { opacity: pressed ? 0.8 : 1 },
                ]}>
                <Card style={styles.card}>
                  <Icon
                    name={CATEGORY_ICONS[category.icon] ?? 'cart'}
                    color={theme.accent}
                    size={32}
                  />
                  <AppText variant="heading">{name}</AppText>
                  {!!description && <AppText muted>{description}</AppText>}
                </Card>
              </Pressable>
            );
          })}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.m },
  cell: { width: '100%' },
  half: { width: 'auto', flexBasis: '45%', flexGrow: 1 },
  card: { flexGrow: 1 },
});
