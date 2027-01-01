import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { WithFlag } from '@/components/flag';
import { Icon } from '@/components/icon';
import { Card } from '@/components/page';
import { StateView } from '@/components/state-view';
import type { RemoteApi } from '@/data/remote/api';
import { recordImageUrl, type PlaceEntry } from '@/data/remote/profile';
import { parseUserId, SignedInPage } from '@/features/profile/signed-in-page';
import { openLocation, StatsList } from '@/features/profile/stats-list';
import { Thumbnail } from '@/features/profile/thumbnail';
import { space, useTheme } from '@/theme';

const KINDS = ['uploaded', 'viewed', 'visited'] as const;

export default function ProfilePlacesScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ kind: string; userId?: string }>();
  const kind = KINDS.find((k) => k === params.kind);
  if (!kind) return <StateView title={t('app.profile.listNotFound')} />;
  const userId = parseUserId(params.userId);

  return (
    <SignedInPage title={t(`profile.stats.locations_${kind}.title`)}>
      {(api) => (
        <StatsList
          key={`${kind}:${userId ?? 'me'}`}
          api={api}
          userId={userId}
          select={(stats) => stats[kind]}
          emptyTitle={t(`profile.stats.locations_${kind}.no_locations`)}
          searchPlaceholder={t(`profile.stats.locations_${kind}.input_placeholder`)}>
          {(places) => (
            <Card>
              {places.map((place, index) => (
                // The same place can be viewed or visited more than once.
                <PlaceRow key={`${place.locationId}:${index}`} api={api} place={place} />
              ))}
            </Card>
          )}
        </StatsList>
      )}
    </SignedInPage>
  );
}

function PlaceRow({ api, place }: { api: RemoteApi; place: PlaceEntry }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={place.name}
      onPress={() => openLocation(place.locationId)}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}>
      <Thumbnail
        uri={place.image ? recordImageUrl(api, place.image) : undefined}
        size={64}
        fallback="map"
      />
      <View style={styles.text}>
        <AppText style={styles.name}>{place.name}</AppText>
        {place.place !== '' && (
          <WithFlag place={place.place} size={14}>
            <AppText variant="small" muted>
              {place.place}
            </AppText>
          </WithFlag>
        )}
        {place.demolished && (
          <AppText variant="small" style={{ color: theme.warningText }}>
            {t('default.location_types.broken')}
          </AppText>
        )}
        {place.date && (
          <AppText variant="small" muted>
            {place.date}
          </AppText>
        )}
      </View>
      <Icon name="chevron" color={theme.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  text: { flex: 1 },
  name: { fontWeight: '600' },
});
