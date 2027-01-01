import { Image } from 'expo-image';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { WithFlag } from '@/components/flag';
import { Icon } from '@/components/icon';
import { StateView } from '@/components/state-view';
import { Tappable } from '@/components/tappable';
import { distanceMetres, formatDistance } from '@/domain/geo';
import type { Coordinates } from '@/domain/location';
import { useUserData } from '@/state/user-data';
import { radius, space, useTheme } from '@/theme';

import type { ListItem } from './use-explore-model';

type Props = {
  items: ListItem[];
  userPosition: Coordinates | null;
  selectedId?: string | null;
  onSelect: (item: ListItem) => void;
  empty: {
    title: string;
    message?: string;
    loading?: boolean;
    action?: { label: string; onPress: () => void };
  };
  /** The bottom sheet passes its own scroll container. */
  ListComponent?: typeof FlatList;
  /** Only as tall as its rows, for floating panels. */
  fit?: boolean;
  /** Scrolls with the rows, above them. */
  header?: ReactElement;
};

export function LocationList({
  items,
  userPosition,
  selectedId,
  onSelect,
  empty,
  ListComponent = FlatList,
  fit,
  header,
}: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { records } = useUserData();
  // A floating panel or a half-open sheet would hide a message centred in the full height.
  const topEmpty = fit || ListComponent !== FlatList;

  return (
    <ListComponent
      data={items}
      keyExtractor={(item: ListItem) => item.id}
      extraData={[records, selectedId, userPosition]}
      keyboardShouldPersistTaps="handled"
      style={fit && styles.fit}
      contentContainerStyle={[
        styles.content,
        !topEmpty && items.length === 0 && styles.emptyContent,
      ]}
      ListHeaderComponent={header}
      ListEmptyComponent={<StateView {...empty} inline={topEmpty} />}
      renderItem={({ item }: { item: ListItem }) => {
        const record = records[item.id];
        const metres =
          item.distanceMetres ??
          (userPosition && item.coordinates
            ? distanceMetres(userPosition, item.coordinates)
            : null);
        const distance = metres === null ? null : formatDistance(metres);
        return (
          <Tappable
            accessibilityRole="button"
            accessibilityLabel={[
              item.title,
              item.subtitle,
              distance && t('app.explore.away', { distance }),
              record?.favourite && t('app.explore.favouriteState'),
              record?.visitedAt && t('app.explore.visitedState'),
            ]
              .filter(Boolean)
              .join(', ')}
            accessibilityState={{ selected: item.id === selectedId }}
            onPress={() => onSelect(item)}
            pressScale={0.99}
            style={[styles.row, item.id === selectedId && { backgroundColor: theme.surfaceMuted }]}>
            <View aria-hidden style={[styles.marker, { backgroundColor: item.color }]}>
              {item.thumbnail ? (
                <Image
                  source={item.thumbnail}
                  contentFit="cover"
                  transition={150}
                  recyclingKey={item.thumbnail}
                  style={styles.photo}
                />
              ) : (
                <Icon name="pin" color="#ffffff" size={18} />
              )}
            </View>
            <View style={styles.text}>
              <AppText style={styles.title} numberOfLines={2}>
                {item.title}
              </AppText>
              <WithFlag place={item.subtitle} size={14}>
                <AppText variant="small" muted numberOfLines={1}>
                  {item.subtitle}
                </AppText>
              </WithFlag>
            </View>
            {record?.favourite && <Icon name="favourite" color={theme.accent} size={18} filled />}
            {record?.visitedAt && <Icon name="visited" color={theme.accent} size={18} />}
            {distance && (
              <View style={[styles.distance, { backgroundColor: theme.surfaceMuted }]}>
                <AppText variant="small" style={[styles.metres, { color: theme.accent }]}>
                  {distance}
                </AppText>
              </View>
            )}
            <Icon name="chevron" color={theme.textMuted} size={18} />
          </Tappable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: space.s, gap: space.xs },
  emptyContent: { flexGrow: 1 },
  fit: { flexGrow: 0 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingVertical: space.s,
    paddingHorizontal: space.m,
    minHeight: 62,
    borderRadius: radius.m,
    overflow: 'hidden',
  },
  marker: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  // Inset, so the status colour stays visible as a ring.
  photo: { width: 40, height: 40, borderRadius: 20 },
  text: { flex: 1 },
  title: { fontWeight: '600' },
  distance: { paddingHorizontal: space.s, paddingVertical: 2, borderRadius: radius.pill },
  metres: { fontWeight: '700', fontVariant: ['tabular-nums'] },
});
