import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { Banner } from '@/components/banner';
import { Button } from '@/components/button';
import { StateView } from '@/components/state-view';
import { fromLiveId, toLiveId } from '@/data/remote/mappers';
import { useAsync } from '@/data/use-async';
import { useThumbnails } from '@/data/use-thumbnails';
import { LocationList } from '@/features/explore/location-list';
import type { ListItem } from '@/features/explore/use-explore-model';
import { useExplore } from '@/state/explore';
import { useSession } from '@/state/session';
import { useUserData } from '@/state/user-data';
import { space, useTheme } from '@/theme';

const SAVED_COLOR = '#3e444b';

export default function SavedScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { api } = useSession();
  const { records, ready, warning } = useUserData();
  const { userPosition } = useExplore();
  const [view, setView] = useState<'favourites' | 'visited'>('favourites');
  const account = useAsync(api ? 'stats' : null, () => api!.accountStats());
  const thumbnail = useThumbnails([
    ...Object.keys(records),
    ...(account.status === 'ready' ? account.data.visited.map((v) => toLiveId(v.id)) : []),
  ]);

  if (!ready) {
    return <StateView loading title={t('app.saved.loading')} />;
  }

  const items = new Map<string, ListItem>();
  for (const record of Object.values(records)) {
    const wanted = view === 'favourites' ? record.favourite : record.visitedAt !== null;
    // Records of places that are not on the server (from earlier versions) are skipped.
    if (!wanted || !record.summary || fromLiveId(record.locationId) === null) continue;
    const { name, place, latitude, longitude } = record.summary;
    items.set(record.locationId, {
      id: record.locationId,
      title: name,
      subtitle: place || t('app.place.placeNotRecorded'),
      color: SAVED_COLOR,
      coordinates: { latitude, longitude },
    });
  }
  // Places marked as visited on the account, read from the server.
  if (view === 'visited' && account.status === 'ready') {
    for (const visit of account.data.visited) {
      const id = toLiveId(visit.id);
      if (items.has(id)) continue;
      items.set(id, {
        id,
        title: visit.name,
        subtitle: visit.place || t('app.place.placeNotRecorded'),
        color: SAVED_COLOR,
        coordinates: null,
      });
    }
  }

  return (
    <SafeAreaView
      edges={['left', 'right', 'bottom']}
      style={[styles.screen, { backgroundColor: theme.background }]}>
      <View style={styles.column}>
        <View style={styles.header}>
          <AppText variant="title">{t('app.saved.title')}</AppText>
          <View style={styles.row}>
            <Button
              label={t('app.saved.favourites')}
              icon="favourite"
              pill
              selected={view === 'favourites'}
              onPress={() => setView('favourites')}
            />
            <Button
              label={t('app.saved.visited')}
              icon="visited"
              pill
              selected={view === 'visited'}
              onPress={() => setView('visited')}
            />
          </View>
          <AppText variant="small" muted>
            {t('app.saved.storedHere')}
          </AppText>
          {warning && <Banner message={warning} />}
          {view === 'visited' && account.status === 'error' && (
            <Banner
              message={account.message}
              action={{ label: t('app.common.retry'), onPress: account.retry }}
            />
          )}
        </View>
        <LocationList
          items={[...items.values()].map((item) => ({ ...item, thumbnail: thumbnail(item.id) }))}
          userPosition={userPosition}
          onSelect={(item) =>
            router.push({ pathname: '/location/[id]', params: { id: item.id } })
          }
          empty={
            view === 'favourites'
              ? {
                  title: t('app.saved.noFavourites'),
                  message: t('app.saved.noFavouritesText'),
                }
              : account.status === 'loading'
                ? { title: t('app.saved.loadingVisits'), loading: true }
                : {
                    title: t('app.saved.noVisited'),
                    message: t('app.saved.noVisitedText'),
                  }
          }
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center' },
  column: { flex: 1, width: '100%', maxWidth: 760 },
  header: { padding: space.l, gap: space.m },
  row: { flexDirection: 'row', gap: space.s },
});
