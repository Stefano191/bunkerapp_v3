/** The places coming up, nearest first, and those skipped. */
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { WithFlag } from '@/components/flag';
import { Tappable } from '@/components/tappable';
import type { NearbyHit } from '@/data/remote/api';
import { useThumbnails } from '@/data/use-thumbnails';
import { distanceMetres, formatDistance } from '@/domain/geo';
import { LIVE_STATUS } from '@/domain/live-map';
import { bearingBetween } from '@/domain/navigation';
import { space, TOUCH_TARGET, useTheme } from '@/theme';

import { turnBetween } from './roam';
import type { Roaming } from './use-roaming';
import { Arrow } from './widgets';

const SHOWN = 20;

export function UpcomingList({
  roaming,
  onChoose,
}: {
  roaming: Roaming;
  onChoose?: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { live, ranked, target, skipped } = roaming;
  const upcoming = ranked.filter((r) => r.place.id !== target?.id).slice(0, SHOWN);
  const photoOf = useThumbnails([...upcoming.map((r) => r.place), ...skipped].map((p) => p.id));

  const row = (place: NearbyHit) => {
    const photo = photoOf(place.id);
    const metres = live ? distanceMetres(live.position, place.coordinates) : null;
    return (
      <Tappable
        accessibilityRole="button"
        accessibilityLabel={[place.name, metres !== null && formatDistance(metres)]
          .filter(Boolean)
          .join(', ')}
        onPress={() => {
          roaming.choose(place);
          onChoose?.();
        }}
        style={styles.choose}>
        <View style={[styles.marker, { backgroundColor: LIVE_STATUS[place.status].color }]}>
          {photo && <Image source={photo} contentFit="cover" style={styles.photo} />}
        </View>
        <View style={styles.text}>
          <AppText numberOfLines={1} style={styles.name}>
            {place.name}
          </AppText>
          <WithFlag place={place.place} size={14}>
            <AppText variant="small" muted numberOfLines={1}>
              {[t(`app.status.${place.status}`), place.place].filter(Boolean).join(' · ')}
            </AppText>
          </WithFlag>
        </View>
        {live && metres !== null && (
          <View style={styles.way}>
            <Arrow
              degrees={turnBetween(
                live.heading,
                bearingBetween(live.position, place.coordinates),
              )}
              size={16}
              color={theme.textMuted}
            />
            <AppText variant="small" style={styles.name}>
              {formatDistance(metres)}
            </AppText>
          </View>
        )}
      </Tappable>
    );
  };

  return (
    <View>
      {upcoming.map(({ place }) => (
        <View key={place.id} style={[styles.row, { borderBottomColor: theme.border }]}>
          {row(place)}
        </View>
      ))}
      {skipped.length > 0 && (
        <>
          <AppText variant="small" muted style={styles.heading}>
            {t('app.roam.skipped')} ({skipped.length})
          </AppText>
          {skipped.map((place) => (
            <View key={place.id} style={[styles.row, { borderBottomColor: theme.border }]}>
              {row(place)}
              <Button
                label={t('app.roam.restore')}
                icon="refresh"
                iconOnly
                pill
                variant="ghost"
                onPress={() => roaming.restore(place.id)}
              />
            </View>
          ))}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  choose: {
    flex: 1,
    minHeight: TOUCH_TARGET + space.m,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingVertical: space.s,
  },
  marker: { width: 44, height: 44, borderRadius: 22, padding: 3, overflow: 'hidden' },
  photo: { flex: 1, borderRadius: 19 },
  text: { flex: 1 },
  name: { fontWeight: '700' },
  way: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  heading: { marginTop: space.l, fontWeight: '700' },
});
