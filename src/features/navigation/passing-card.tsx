/** Points out a place being passed: what it is, how far, and in which direction. */
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { Tappable } from '@/components/tappable';
import type { NearbyHit } from '@/data/remote/api';
import { useThumbnails } from '@/data/use-thumbnails';
import { formatDistance } from '@/domain/geo';
import type { Coordinates } from '@/domain/location';
import { bearingBetween } from '@/domain/navigation';
import { LIVE_STATUS } from '@/domain/live-map';
import { usePhotoViewer } from '@/features/photos/viewer';
import { radius, space, useTheme } from '@/theme';

import type { Passing } from './passing';

export function PassingCard({
  passing,
  position,
  bearing,
  onDismiss,
}: {
  passing: Passing<NearbyHit>;
  position: Coordinates;
  /** The way the map points, which the arrow is turned against. */
  bearing: number;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [show, viewer] = usePhotoViewer();
  const { place, metres, others } = passing;
  const photo = useThumbnails([place.id])(place.id);
  const color = LIVE_STATUS[place.status].color;
  // Places without a photo show a drawing instead, which is not worth enlarging.
  const enlargeable = photo && !photo.includes('/tekeningen/');
  const marker = (
    <View style={[styles.marker, { backgroundColor: color }]}>
      {photo ? (
        <Image source={photo} contentFit="cover" transition={150} style={styles.photo} />
      ) : (
        <Icon name="pin" color="#ffffff" size={20} />
      )}
    </View>
  );

  return (
    <Animated.View
      key={place.id}
      entering={FadeInUp.duration(260)}
      exiting={FadeOutUp.duration(180)}
      accessibilityLiveRegion="polite"
      style={[styles.card, { backgroundColor: theme.surface, boxShadow: theme.shadow }]}>
      {enlargeable ? (
        <Tappable
          accessibilityRole="button"
          accessibilityLabel={`${t('app.viewer.open')}: ${place.name}`}
          onPress={() => show([{ key: photo, uri: photo, caption: place.name }])}
          style={styles.enlarge}>
          {marker}
        </Tappable>
      ) : (
        marker
      )}
      {viewer}
      <View style={styles.text}>
        <AppText variant="small" style={[styles.heading, { color: theme.accent }]}>
          {t('app.nav.passing')}
          {others > 0 ? ` · +${others}` : ''}
        </AppText>
        <AppText style={styles.name} numberOfLines={2}>
          {place.name}
        </AppText>
        <View style={styles.where}>
          <View
            style={{
              transform: [
                { rotate: `${bearingBetween(position, place.coordinates) - bearing}deg` },
              ],
            }}>
            <Icon name="straight" color={theme.textMuted} size={16} />
          </View>
          <AppText variant="small" muted numberOfLines={1}>
            {formatDistance(metres)} · {t(`app.status.${place.status}`)}
          </AppText>
        </View>
      </View>
      <Button
        label={t('app.common.dismissMessage')}
        icon="close"
        iconOnly
        pill
        small
        variant="ghost"
        onPress={onDismiss}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    padding: space.s,
    borderRadius: radius.l,
  },
  marker: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  // Inset, so the status colour stays visible as a ring.
  photo: { width: 52, height: 52, borderRadius: 26 },
  enlarge: { borderRadius: 30 },
  text: { flex: 1 },
  heading: { fontWeight: '700' },
  name: { fontWeight: '700' },
  where: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
});
