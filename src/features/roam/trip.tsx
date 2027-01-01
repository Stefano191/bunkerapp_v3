/** The figures of a trip, as a row, and what is shown when it ends. */
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { WithFlag } from '@/components/flag';
import { Icon } from '@/components/icon';
import { SheetModal } from '@/components/sheet-modal';
import { Tappable } from '@/components/tappable';
import type { NearbyHit } from '@/data/remote/api';
import { formatDistance } from '@/domain/geo';
import { formatDuration } from '@/features/navigation/maneuver';
import { space, TOUCH_TARGET, useTheme } from '@/theme';

import { averageSpeed, type RoamMode, type Trip } from './roam';
import { Traveller } from './traveller';

const clock = (ms: number) => {
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, '0');
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
    : `${minutes}:${seconds}`;
};

const kmh = (metresPerSecond: number) => Math.round(metresPerSecond * 3.6);

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <AppText style={styles.value} numberOfLines={1}>
        {value}
      </AppText>
      <AppText muted style={styles.caption} numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}

export function TripStats({
  trip,
  elapsedMs,
  speed,
}: {
  trip: Trip;
  elapsedMs: number;
  speed: number;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.row}>
      <Stat label={t('app.roam.distance')} value={formatDistance(trip.metres)} />
      <Stat label={t('app.roam.time')} value={clock(elapsedMs)} />
      <Stat label={t('app.nav.kmh')} value={String(kmh(speed))} />
    </View>
  );
}

export function TripSummary({
  visible,
  trip,
  elapsedMs,
  mode,
  visits,
  onContinue,
  onDone,
  onOpen,
}: {
  visible: boolean;
  trip: Trip;
  elapsedMs: number;
  mode: RoamMode;
  visits: readonly NearbyHit[];
  onContinue: () => void;
  onDone: () => void;
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <SheetModal
      visible={visible}
      title={t('app.roam.summary')}
      onClose={onContinue}
      footer={
        <>
          <Button label={t('app.nav.continue')} pill onPress={onContinue} />
          <Button
            label={t('app.common.done')}
            pill
            variant="primary"
            onPress={onDone}
            style={styles.done}
          />
        </>
      }>
      <View style={styles.figure}>
        <Traveller mode={mode} speed={visible ? (mode === 'walk' ? 1.4 : 5) : 0} size={92} />
      </View>
      <View style={styles.row}>
        <Stat label={t('app.roam.distance')} value={formatDistance(trip.metres)} />
        <Stat label={t('app.roam.time')} value={formatDuration(elapsedMs / 1000, t)} />
        <Stat
          label={`${t('app.roam.average')} (${t('app.nav.kmh')})`}
          value={String(kmh(averageSpeed(trip)))}
        />
      </View>
      <AppText variant="heading" style={styles.heading}>
        {t('app.roam.visitedPlaces')} ({visits.length})
      </AppText>
      {visits.length === 0 && <AppText muted>{t('app.roam.noVisits')}</AppText>}
      {visits.map((place) => (
        <Tappable
          key={place.id}
          accessibilityRole="button"
          accessibilityLabel={place.name}
          onPress={() => onOpen(place.id)}
          style={[styles.visit, { borderBottomColor: theme.border }]}>
          <Icon name="visited" color={theme.accent} size={22} />
          <View style={styles.name}>
            <AppText numberOfLines={1}>{place.name}</AppText>
            <WithFlag place={place.place} size={14}>
              <AppText variant="small" muted numberOfLines={1}>
                {place.place}
              </AppText>
            </WithFlag>
          </View>
          <Icon name="chevron" color={theme.textMuted} />
        </Tappable>
      ))}
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.s },
  stat: { flex: 1, alignItems: 'center' },
  value: { fontSize: 18, lineHeight: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
  caption: { fontSize: 11, lineHeight: 14 },
  figure: { alignItems: 'center' },
  heading: { marginTop: space.m },
  visit: {
    minHeight: TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingVertical: space.s,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  name: { flex: 1 },
  done: { flex: 1 },
});
