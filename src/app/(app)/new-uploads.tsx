import { Image } from 'expo-image';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { AppText } from '@/components/app-text';
import type { RemoteApi } from '@/data/remote/api';
import { listNewLocations, listNewPhotos, type PlacePhoto } from '@/data/remote/contributions';
import { useAsync } from '@/data/use-async';
import { Chips, openLocation, SignedInPage, TextField } from '@/features/contributions/common';
import { ListState, Paged, PlaceCard } from '@/features/contributions/lists';
import { usePhotoViewer } from '@/features/photos/viewer';
import { radius, space, useTheme, WIDE_BREAKPOINT } from '@/theme';

type Tab = 'locations' | 'images';

export default function NewUploadsScreen() {
  const { t } = useTranslation();
  return (
    <SignedInPage title={t('new_uploads.title')}>
      {(api) => <Feed api={api} />}
    </SignedInPage>
  );
}

function Feed({ api }: { api: RemoteApi }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('locations');
  const [search, setSearch] = useState('');

  return (
    <>
      <Chips<Tab>
        options={[
          { value: 'locations', label: t('new_uploads.menu.new_locations') },
          { value: 'images', label: t('new_uploads.menu.new_images') },
        ]}
        value={tab}
        onChange={setTab}
      />
      <TextField
        label={t('app.newUploads.searchByName')}
        value={search}
        autoCorrect={false}
        onChangeText={setSearch}
      />
      {tab === 'locations' ? (
        <Locations api={api} search={search} />
      ) : (
        <Photos api={api} search={search} />
      )}
    </>
  );
}

const matching = <T extends { name: string }>(items: T[], search: string) => {
  const query = search.trim().toLowerCase();
  return query ? items.filter((i) => i.name.toLowerCase().includes(query)) : items;
};

function Locations({ api, search }: { api: RemoteApi; search: string }) {
  const { t } = useTranslation();
  const state = useAsync('new-locations', () => listNewLocations(api));
  const shown =
    state.status === 'ready' ? { ...state, data: matching(state.data, search) } : state;
  return (
    <ListState state={shown} empty={t('new_uploads.not_found_locations')}>
      {(items) => (
        // Searching starts again at the first page.
        <Paged key={search} items={items} pageSize={10}>
          {(page) => page.map((place) => <PlaceCard key={place.id} place={place} />)}
        </Paged>
      )}
    </ListState>
  );
}

function Photos({ api, search }: { api: RemoteApi; search: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const wide = useWindowDimensions().width >= WIDE_BREAKPOINT;
  const state = useAsync('new-photos', () => listNewPhotos(api));
  const matched = state.status === 'ready' ? matching(state.data, search) : [];
  const [show, viewer] = usePhotoViewer((photo, _index, close) => [
    {
      icon: 'pin',
      label: t('app.common.openLocation'),
      prominent: true,
      onPress: () => {
        const found = matched.find((p) => p.key === photo.key);
        close();
        if (found) openLocation(found.locationId);
      },
    },
  ]);
  const shown = state.status === 'ready' ? { ...state, data: matched } : state;
  const open = (photo: PlacePhoto) =>
    show(
      matched.map((p) => ({ key: p.key, uri: p.url, caption: p.name, detail: p.detail })),
      matched.indexOf(photo),
    );

  return (
    <ListState state={shown} empty={t('new_uploads.not_found_pictures')}>
      {(items) => (
        <>
          <Paged key={search} items={items} pageSize={wide ? 24 : 12}>
            {(page) => (
              <View style={styles.grid}>
                {page.map((photo) => (
                  <Pressable
                    key={photo.key}
                    accessibilityRole="button"
                    accessibilityLabel={t('app.place.photoOf', { name: photo.name })}
                    onPress={() => open(photo)}
                    style={[styles.cell, { flexBasis: wide ? 220 : 140 }]}>
                    <Image
                      source={photo.url}
                      transition={150}
                      style={[styles.image, { backgroundColor: theme.surfaceMuted }]}
                    />
                    <AppText variant="small" numberOfLines={1}>
                      {photo.name}
                    </AppText>
                    <AppText variant="small" muted numberOfLines={1}>
                      {photo.detail}
                    </AppText>
                  </Pressable>
                ))}
              </View>
            )}
          </Paged>
          {viewer}
        </>
      )}
    </ListState>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  cell: { flexGrow: 1, maxWidth: 320, gap: space.xs },
  image: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.m },
});
