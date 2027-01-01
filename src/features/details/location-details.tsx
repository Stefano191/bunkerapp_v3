import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { FlatList, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { WithFlag } from '@/components/flag';
import { Icon } from '@/components/icon';
import { StateView } from '@/components/state-view';
import { Tappable } from '@/components/tappable';
import { useAsync } from '@/data/use-async';
import { NEARBY_RADII_KM, type LocationExtras } from '@/domain/bunker-type';
import { countryLabel } from '@/domain/countries';
import { formatCoordinates, distanceMetres, formatDistance } from '@/domain/geo';
import {
  describePeriods,
  describePlace,
  type Coordinates,
  type HistoricalLocation,
  type Photo,
} from '@/domain/location';
import type { Selection } from '@/features/explore/use-explore-model';
import { usePhotoViewer } from '@/features/photos/viewer';
import { formatNumber } from '@/i18n/format';
import { useExplore } from '@/state/explore';
import { useSession } from '@/state/session';
import { radius, space, TOUCH_TARGET, useTheme } from '@/theme';

import { BunkerTypeInfo } from './bunker-type-info';
import { LocationActions } from './location-actions';
import { LocationPreview } from './location-preview';

/** Loading, failure and content states of the selected place. */
export function SelectionDetails({
  selection,
  onClose,
  hideHeader,
  ScrollComponent = ScrollView,
  fit,
}: {
  selection: Selection;
  onClose?: () => void;
  hideHeader?: boolean;
  ScrollComponent?: typeof ScrollView;
  /** Only as tall as its content, for floating panels. */
  fit?: boolean;
}) {
  const { t } = useTranslation();
  if (selection.status === 'ready') {
    return (
      <LocationDetails
        location={selection.location}
        extras={selection.extras}
        onClose={onClose}
        hideHeader={hideHeader}
        ScrollComponent={ScrollComponent}
        fit={fit}
      />
    );
  }
  if (selection.status === 'loading' && selection.preview) {
    const { preview } = selection;
    return (
      <ScrollComponent
        style={fit && styles.fit}
        contentContainerStyle={[styles.content, hideHeader && styles.sheetContent]}>
        {!hideHeader && (
          <DetailsHeader title={preview.title} subtitle={preview.subtitle} onClose={onClose} />
        )}
        <LocationPreview preview={preview} />
      </ScrollComponent>
    );
  }
  return (
    <View style={!fit && styles.flex}>
      {onClose && (
        <Button
          label={t('app.place.closeDetails')}
          icon="close"
          iconOnly
          pill
          onPress={onClose}
          style={styles.floatingClose}
        />
      )}
      {selection.status === 'loading' ? (
        <StateView loading title={t('app.place.loading')} inline={fit} />
      ) : (
        <StateView
          title={t('app.place.openFailed')}
          message={selection.message}
          action={{ label: t('app.common.tryAgain'), onPress: selection.retry }}
          inline={fit}
        />
      )}
    </View>
  );
}

type Props = {
  location: HistoricalLocation;
  extras?: LocationExtras;
  onClose?: () => void;
  /** The bottom sheet shows the name itself and passes its scroll container. */
  hideHeader?: boolean;
  ScrollComponent?: typeof ScrollView;
  fit?: boolean;
};

export function LocationDetails({
  location,
  extras,
  onClose,
  hideHeader,
  ScrollComponent = ScrollView,
  fit,
}: Props) {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { userPosition } = useExplore();
  const category =
    location.condition === 'demolished' && location.category === 'site'
      ? t('app.place.demolishedSite')
      : t(`app.categories.${location.category}`);

  return (
    <ScrollComponent
      style={fit && styles.fit}
      contentContainerStyle={[styles.content, hideHeader && styles.sheetContent]}
      keyboardShouldPersistTaps="handled">
      {!hideHeader && (
        <DetailsHeader
          title={location.name}
          subtitle={`${category} · ${describePlace(location, t)}`}
          country={location.country}
          onClose={onClose}
        />
      )}

      <LocationActions location={location} />

      <Gallery
        photos={location.photos}
        caption={location.name}
        detail={`${category} · ${describePlace(location, t)}`}
      />

      <Section title={t('app.place.visiting')}>
        <AppText variant="small" muted>
          {t('app.place.conditionsNote')}
        </AppText>
      </Section>

      <Section title={t('app.place.history')}>
        <AppText muted={!location.description}>
          {location.description ?? t('app.place.noDescription')}
        </AppText>
        <Field label={t('app.place.period')} value={describePeriods(location.periods, t)} />
        {location.builder && (
          <Field
            label={t('app.place.builtBy')}
            value={countryLabel(location.builder, t, i18n.language)}
            flag={location.builder}
          />
        )}
        <Field label={t('app.place.condition')} value={t(`app.conditions.${location.condition}`)} />
      </Section>

      {extras?.bunkerType && (
        <Section title={extras.bunkerType.name}>
          <BunkerTypeInfo type={extras.bunkerType} />
        </Section>
      )}

      <Section title={t('app.place.position')}>
        {extras?.areaName && <Field label={t('app.place.area')} value={extras.areaName} />}
        <Field
          label={t('app.place.coordinates')}
          value={formatCoordinates(location.coordinates)}
        />
        <Field
          label={t('app.place.distance')}
          value={
            userPosition
              ? t('app.place.straightLine', {
                  distance: formatDistance(distanceMetres(userPosition, location.coordinates)),
                })
              : t('app.place.useMyLocation')
          }
        />
        <NearbyStats coordinates={location.coordinates} />
      </Section>

      {location.photos.length === 0 && (
        <Section title={t('app.place.photos')}>
          <AppText muted>{t('app.place.noPhotos')}</AppText>
        </Section>
      )}

      <Section title={t('app.place.sources')}>
        {location.sources.length === 0 ? (
          <AppText muted>{t('app.place.noSources')}</AppText>
        ) : (
          location.sources.map((source) =>
            source.url ? (
              <Pressable
                key={source.title}
                accessibilityRole="link"
                style={styles.link}
                onPress={() => Linking.openURL(source.url!).catch(() => undefined)}>
                <AppText style={{ color: theme.accent }}>{source.title}</AppText>
              </Pressable>
            ) : (
              <AppText key={source.title}>{source.title}</AppText>
            ),
          )
        )}
      </Section>
    </ScrollComponent>
  );
}

function DetailsHeader({
  title,
  subtitle,
  country,
  onClose,
}: {
  title: string;
  subtitle: string;
  /** Name of the country the place is in. */
  country?: string;
  onClose?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.header}>
      <View style={styles.flex}>
        <AppText variant="title">{title}</AppText>
        <WithFlag place={country ?? subtitle}>
          <AppText muted>{subtitle}</AppText>
        </WithFlag>
      </View>
      {onClose && (
        <Button label={t('app.place.closeDetails')} icon="close" iconOnly pill onPress={onClose} />
      )}
    </View>
  );
}

/** Full-size photos are large, so they are only fetched as they come into reach. */
function Gallery({
  photos,
  caption,
  detail,
}: {
  photos: Photo[];
  caption: string;
  detail: string;
}) {
  const [show, viewer] = usePhotoViewer();
  if (photos.length === 0) return null;
  const open = (index: number) =>
    show(
      photos.map((photo) => ({ key: String(photo.id), uri: photo.uri, caption, detail })),
      index,
    );
  return (
    <>
      {photos.length === 1 ? (
        <PhotoView photo={photos[0]} onPress={() => open(0)} single />
      ) : (
        <FlatList
          horizontal
          nestedScrollEnabled
          data={photos}
          keyExtractor={(photo) => String(photo.id)}
          renderItem={({ item, index }) => <PhotoView photo={item} onPress={() => open(index)} />}
          initialNumToRender={2}
          maxToRenderPerBatch={2}
          windowSize={3}
          contentContainerStyle={styles.gallery}
        />
      )}
      {viewer}
    </>
  );
}

function PhotoView({
  photo,
  onPress,
  single,
}: {
  photo: Photo;
  onPress: () => void;
  single?: boolean;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={t('app.viewer.open')}
      onPress={onPress}
      pressScale={0.98}
      style={[styles.photo, single && styles.singlePhoto]}>
      <Image
        source={photo.uri}
        accessibilityLabel={t('app.place.photo')}
        contentFit="cover"
        transition={150}
        style={[styles.image, { backgroundColor: theme.surfaceMuted }]}
      />
      <View style={styles.enlarge}>
        <Icon name="fit" color="#ffffff" size={15} />
      </View>
    </Tappable>
  );
}

function NearbyStats({ coordinates }: { coordinates: Coordinates }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const { api } = useSession();
  const counts = useAsync(api && `${coordinates.latitude},${coordinates.longitude}`, () =>
    api!.nearby(coordinates),
  );
  // Optional information; the place shows without it.
  if (counts.status === 'error') return null;
  return (
    <View style={styles.nearby}>
      {NEARBY_RADII_KM.map((radiusKm, index) => (
        <View key={radiusKm} style={[styles.stat, { backgroundColor: theme.surfaceMuted }]}>
          <AppText variant="heading">
            {counts.status === 'ready' ? formatNumber(counts.data[index].count) : '…'}
          </AppText>
          <AppText variant="small" muted>
            {t('app.place.within', { km: radiusKm })}
          </AppText>
        </View>
      ))}
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <View style={[styles.section, { borderTopColor: theme.border }]}>
      <AppText variant="heading">{title}</AppText>
      {children}
    </View>
  );
}

function Field({ label, value, flag }: { label: string; value: string; flag?: string }) {
  return (
    <WithFlag code={flag}>
      <AppText>
        <AppText muted>{label}: </AppText>
        {value}
      </AppText>
    </WithFlag>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.l, gap: space.l },
  sheetContent: { paddingTop: space.xs, paddingBottom: space.xl * 2 },
  header: { flexDirection: 'row', gap: space.m, alignItems: 'flex-start' },
  flex: { flex: 1 },
  fit: { flexGrow: 0 },
  floatingClose: { alignSelf: 'flex-end', margin: space.m },
  section: { gap: space.s, paddingTop: space.m, borderTopWidth: StyleSheet.hairlineWidth },
  gallery: { gap: space.s },
  photo: { width: 260, gap: space.xs },
  singlePhoto: { width: '100%' },
  image: { width: '100%', aspectRatio: 16 / 10, borderRadius: radius.m },
  enlarge: {
    position: 'absolute',
    right: space.s,
    bottom: space.s,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    pointerEvents: 'none',
  },
  nearby: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  stat: { flexGrow: 1, padding: space.s, borderRadius: radius.m, alignItems: 'center' },
  link: { minHeight: TOUCH_TARGET, justifyContent: 'center' },
});
