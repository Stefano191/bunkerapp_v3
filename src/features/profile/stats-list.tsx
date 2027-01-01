import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/button';
import { StateView } from '@/components/state-view';
import type { RemoteApi } from '@/data/remote/api';
import { toLiveId } from '@/data/remote/mappers';
import { fetchUserStats, type UserStats } from '@/data/remote/profile';
import { useAsync } from '@/data/use-async';
import { TextField } from '@/features/auth/text-field';
import { formatNumber } from '@/i18n/format';

import { useProfileRevision } from './revision';

const PAGE = 30;

export const openLocation = (locationId: number) =>
  router.push({ pathname: '/location/[id]', params: { id: toLiveId(locationId) } });

type Props<T> = {
  api: RemoteApi;
  userId?: number;
  select: (stats: UserStats) => T[];
  emptyTitle: string;
  searchPlaceholder: string;
  children: (items: T[]) => ReactNode;
};

/** Loading, name filter and paging shared by the lists on a profile. */
export function StatsList<T extends { name: string }>({
  api,
  userId,
  select,
  emptyTitle,
  searchPlaceholder,
  children,
}: Props<T>) {
  const { t } = useTranslation();
  const revision = useProfileRevision();
  const stats = useAsync(`user-stats:${userId ?? 'me'}:${revision}`, () =>
    fetchUserStats(api, userId),
  );
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);

  if (stats.status === 'error') {
    return (
      <StateView
        title={t('default_notifications.error')}
        message={stats.message}
        action={{ label: t('default.retry'), onPress: stats.retry }}
      />
    );
  }
  if (stats.status !== 'ready') return <StateView loading title={t('app.common.loading')} />;

  const all = select(stats.data);
  if (all.length === 0) return <StateView title={emptyTitle} />;
  const needle = query.trim().toLowerCase();
  const matches = needle ? all.filter((item) => item.name.toLowerCase().includes(needle)) : all;

  return (
    <>
      <TextField
        label={searchPlaceholder}
        value={query}
        onChangeText={(value) => {
          setQuery(value);
          setLimit(PAGE);
        }}
        autoCorrect={false}
        returnKeyType="search"
      />
      {children(matches.slice(0, limit))}
      {matches.length > limit && (
        <Button
          label={t('app.profile.showMore', { number: formatNumber(matches.length - limit) })}
          pill
          onPress={() => setLimit(limit + PAGE)}
        />
      )}
    </>
  );
}
