import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { StateView } from '@/components/state-view';
import type { RemoteApi } from '@/data/remote/api';
import {
  fetchCategories,
  fetchItems,
  formatCents,
  itemImageUrl,
  localized,
  type Item,
} from '@/data/remote/webshop';
import { useAsync } from '@/data/use-async';
import { COUNTRY_KEYS } from '@/features/webshop/countries';
import { Field } from '@/features/webshop/field';
import { CartLink, WebshopPage } from '@/features/webshop/webshop-page';
import { formatNumber } from '@/i18n/format';
import { radius, space, useTheme, WIDE_BREAKPOINT } from '@/theme';

export default function CategoryScreen() {
  const { t } = useTranslation();
  const { categoryId } = useLocalSearchParams<{ categoryId: string }>();
  return (
    <WebshopPage title={t('webshop.webshop_popup_items.title_all')}>
      {/* "all" (or anything that is not a number) starts without a category filter. */}
      {(api) => <Items key={categoryId} api={api} categoryId={Number(categoryId) || null} />}
    </WebshopPage>
  );
}

const toggle = <T,>(list: T[], value: T) =>
  list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

function Items({ api, categoryId }: { api: RemoteApi; categoryId: number | null }) {
  const { t, i18n } = useTranslation();
  const catalog = useAsync('webshop-catalog', () =>
    Promise.all([fetchItems(api), fetchCategories(api)]),
  );
  const [query, setQuery] = useState('');
  const [categories, setCategories] = useState(categoryId ? [categoryId] : []);
  const [wars, setWars] = useState<string[]>([]);
  const [builders, setBuilders] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const width = useWindowDimensions().width;
  const columns = width >= WIDE_BREAKPOINT ? 4 : 2;

  if (catalog.status === 'error') {
    return (
      <StateView
        title={t('webshop.webshop_popup_items.no_data')}
        message={catalog.message}
        action={{ label: t('default.retry'), onPress: catalog.retry }}
      />
    );
  }
  if (catalog.status !== 'ready') {
    return <StateView loading title={t('webshop.webshop_popup_items.title_all')} />;
  }

  const [items, allCategories] = catalog.data;
  const name = (item: Item) => localized(i18n.language, item.name, item.nameEn);
  const search = query.trim().toLowerCase();
  const visible = items.filter(
    (item) =>
      name(item).toLowerCase().includes(search) &&
      // Items without a category belong to every category.
      (!categories.length || item.categoryId === null || categories.includes(item.categoryId)) &&
      (!wars.length || wars.includes(item.war)) &&
      (!builders.length || builders.includes(item.builder)),
  );
  const unique = (values: string[]) => [...new Set(values.filter(Boolean))];

  const groups = [
    {
      label: t('webshop.webshop_popup_items.filters.category'),
      options: allCategories.map((c) => ({
        key: String(c.id),
        label: localized(i18n.language, c.name, c.nameEn),
        selected: categories.includes(c.id),
        onPress: () => setCategories(toggle(categories, c.id)),
      })),
    },
    {
      label: t('webshop.webshop_popup_items.filters.wars'),
      options: unique(items.map((i) => i.war)).map((war) => ({
        key: war,
        label: t(`default.wars.${war}`, { defaultValue: war }),
        selected: wars.includes(war),
        onPress: () => setWars(toggle(wars, war)),
      })),
    },
    {
      label: t('webshop.webshop_popup_items.filters.builders'),
      options: unique(items.map((i) => i.builder)).map((builder) => ({
        key: builder,
        label: t(`location_flag_countries.${COUNTRY_KEYS[builder]}`, { defaultValue: builder }),
        selected: builders.includes(builder),
        onPress: () => setBuilders(toggle(builders, builder)),
      })),
    },
  ].filter((group) => group.options.length > 0);

  const active = categories.length + wars.length + builders.length;

  return (
    <>
      <CartLink api={api} />
      <Field
        label={t('webshop.webshop_popup_items.filters.search_placeholder')}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="while-editing"
      />
      <Button
        icon="filter"
        pill
        label={
          active
            ? t('app.explore.filtersCount', { number: formatNumber(active) })
            : t('app.explore.filters')
        }
        selected={showFilters}
        onPress={() => setShowFilters(!showFilters)}
        style={styles.filterButton}
      />
      {showFilters &&
        groups.map((group) => (
          <View key={group.label} style={styles.group}>
            <AppText variant="heading">{group.label}</AppText>
            <View style={styles.chips}>
              {group.options.map(({ key, ...option }) => (
                <Button key={key} pill {...option} />
              ))}
            </View>
          </View>
        ))}
      {visible.length === 0 ? (
        <StateView
          title={t(
            items.length
              ? 'webshop.webshop_popup_items.no_results'
              : 'webshop.webshop_popup_items.no_data',
          )}
        />
      ) : (
        <View style={styles.grid}>
          {visible.map((item) => (
            <ItemCard key={item.id} api={api} item={item} name={name(item)} columns={columns} />
          ))}
        </View>
      )}
    </>
  );
}

type ItemCardProps = { api: RemoteApi; item: Item; name: string; columns: number };

function ItemCard({ api, item, name, columns }: ItemCardProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const soldOut = item.stock === 0 ? t('webshop.webshop_popup_items.item.out_of_stock') : null;
  return (
    <View style={[styles.cell, { width: `${100 / columns}%` }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[name, formatCents(item.priceCents), soldOut].filter(Boolean).join(', ')}
        onPress={() =>
          router.push({ pathname: '/webshop/item/[itemId]', params: { itemId: String(item.id) } })
        }
        style={({ pressed }) => [
          styles.card,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            transform: [{ scale: pressed ? 0.97 : 1 }],
          },
        ]}>
        <View style={styles.picture}>
          <Image
            source={itemImageUrl(api, item.image)}
            contentFit="contain"
            transition={150}
            style={StyleSheet.absoluteFill}
          />
        </View>
        <AppText variant="small" numberOfLines={2} style={styles.name}>
          {name}
        </AppText>
        <AppText>{formatCents(item.priceCents)}</AppText>
        {soldOut && (
          <AppText variant="small" style={{ color: theme.warningText }}>
            {soldOut}
          </AppText>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  filterButton: { alignSelf: 'flex-start' },
  group: { gap: space.s },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  grid: { flexDirection: 'row', flexWrap: 'wrap', margin: -space.xs },
  cell: { padding: space.xs },
  card: { flex: 1, borderWidth: 1, borderRadius: radius.l, padding: space.m, gap: space.xs },
  picture: { aspectRatio: 1 },
  name: { fontWeight: '600' },
});
