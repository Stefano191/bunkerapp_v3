import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { WithFlag } from '@/components/flag';
import { Tappable } from '@/components/tappable';
import type { RemoteApi } from '@/data/remote/api';
import { recordImageUrl, type PhotoEntry } from '@/data/remote/profile';
import { usePhotoViewer } from '@/features/photos/viewer';
import { parseUserId, SignedInPage } from '@/features/profile/signed-in-page';
import { openLocation, StatsList } from '@/features/profile/stats-list';
import { radius, space, useTheme } from '@/theme';

export default function ProfilePhotosScreen() {
  const { t } = useTranslation();
  const userId = parseUserId(useLocalSearchParams<{ userId?: string }>().userId);

  return (
    <SignedInPage title={t('profile.tabs.uploaded_images.title')}>
      {(api) => (
        <StatsList
          key={userId ?? 'me'}
          api={api}
          userId={userId}
          select={(stats) => stats.photos}
          emptyTitle={t('profile.tabs.uploaded_images.no_images')}
          searchPlaceholder={t('profile.stats.pictures_uploaded.input_placeholder')}>
          {(photos) => <PhotoGrid api={api} photos={photos} />}
        </StatsList>
      )}
    </SignedInPage>
  );
}

/** The photo opens full screen; the name below it opens the place. */
function PhotoGrid({ api, photos }: { api: RemoteApi; photos: PhotoEntry[] }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [show, viewer] = usePhotoViewer((photo, index, close) => [
    {
      icon: 'pin',
      label: t('app.common.openLocation'),
      prominent: true,
      onPress: () => {
        close();
        openLocation(photos[index].locationId);
      },
    },
  ]);
  const details = photos.map((photo) =>
    [photo.place, photo.uploader].filter(Boolean).join(' · '),
  );
  const open = (index: number) =>
    show(
      photos.map((photo, i) => ({
        key: `${photo.image}:${i}`,
        uri: recordImageUrl(api, photo.image),
        caption: photo.name,
        detail: details[i],
      })),
      index,
    );

  return (
    <View style={styles.grid}>
      {photos.map((photo, index) => (
        <View
          key={`${photo.image}:${index}`}
          style={[styles.tile, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Tappable
            accessibilityRole="button"
            accessibilityLabel={t('app.place.photoOf', { name: photo.name })}
            onPress={() => open(index)}>
            <Image
              source={{ uri: recordImageUrl(api, photo.image) }}
              style={[styles.image, { backgroundColor: theme.surfaceMuted }]}
              contentFit="cover"
            />
          </Tappable>
          <Tappable
            accessibilityRole="link"
            accessibilityLabel={`${t('app.common.openLocation')}: ${photo.name}`}
            onPress={() => openLocation(photo.locationId)}
            style={styles.caption}>
            <AppText variant="small" numberOfLines={1}>
              {photo.name}
            </AppText>
            <WithFlag place={photo.place} size={14}>
              <AppText variant="small" muted numberOfLines={1}>
                {details[index]}
              </AppText>
            </WithFlag>
          </Tappable>
        </View>
      ))}
      {viewer}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  // The maximum keeps a single photo on the last row from filling the width.
  tile: {
    flexGrow: 1,
    flexBasis: 150,
    maxWidth: 330,
    borderWidth: 1,
    borderRadius: radius.m,
    overflow: 'hidden',
  },
  image: { width: '100%', aspectRatio: 4 / 3 },
  caption: { padding: space.s },
});
