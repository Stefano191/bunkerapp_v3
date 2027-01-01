import { Image } from 'expo-image';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { WithFlag } from '@/components/flag';
import { Card } from '@/components/page';
import { StateView } from '@/components/state-view';
import type { ListedPlace } from '@/data/remote/contributions';
import type { AsyncState } from '@/data/use-async';
import { radius, space, TOUCH_TARGET, useTheme } from '@/theme';

import { openLocation } from './common';

/** Loading, failure and empty states shared by the contribution lists. */
export function ListState<T>({
  state,
  empty,
  children,
}: {
  state: AsyncState<T[]> & { retry: () => void };
  empty: string;
  children: (items: T[]) => React.ReactNode;
}) {
  const { t } = useTranslation();
  if (state.status === 'error') {
    return (
      <StateView
        title={t('contributions.errors.Er is een fout opgetreden')}
        message={state.message}
        action={{ label: t('default.retry'), onPress: state.retry }}
      />
    );
  }
  if (state.status !== 'ready') return <StateView loading title={t('app.common.loading')} />;
  if (state.data.length === 0) return <StateView title={empty} />;
  return <>{children(state.data)}</>;
}

/** Shows a long list a page at a time. */
export function Paged<T>({
  items,
  pageSize,
  children,
}: {
  items: T[];
  pageSize: number;
  children: (page: T[]) => React.ReactNode;
}) {
  const { t } = useTranslation();
  const [start, setStart] = useState(0);
  const first = start < items.length ? start : 0;
  const end = Math.min(first + pageSize, items.length);
  return (
    <>
      {children(items.slice(first, end))}
      <View style={styles.pager}>
        <Button
          label={t('default.previous')}
          disabled={first === 0}
          onPress={() => setStart(Math.max(0, first - pageSize))}
        />
        <AppText variant="small">
          {first + 1} - {end} ({items.length})
        </AppText>
        <Button
          label={t('default.next')}
          disabled={end >= items.length}
          onPress={() => setStart(end)}
        />
      </View>
    </>
  );
}

export function PlaceCard({ place }: { place: ListedPlace }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${place.name} ${place.place}`}
      onPress={() => openLocation(place.id)}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
      <Card style={styles.place}>
        <View style={[styles.thumbnail, { backgroundColor: theme.surfaceMuted }]}>
          {place.imageUrl && <Image source={place.imageUrl} style={styles.fill} />}
        </View>
        <View style={styles.text}>
          <AppText variant="heading">{place.name}</AppText>
          <WithFlag place={place.place} size={14}>
            <AppText variant="small" muted>
              {[place.demolished ? t('app.status.demolished') : '', place.place]
                .filter(Boolean)
                .join(' · ')}
            </AppText>
          </WithFlag>
          {place.reporter ? (
            <AppText variant="small" muted>
              {place.reporter}
            </AppText>
          ) : null}
        </View>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pager: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.s,
    minHeight: TOUCH_TARGET,
  },
  place: { flexDirection: 'row', alignItems: 'center' },
  thumbnail: { width: 72, height: 72, borderRadius: radius.s, overflow: 'hidden' },
  fill: { width: '100%', height: '100%' },
  text: { flex: 1 },
});
