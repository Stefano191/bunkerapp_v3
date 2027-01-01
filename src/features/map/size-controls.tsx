import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { SCALE_MAX, SCALE_MIN, useSettings } from '@/state/settings';
import { space } from '@/theme';

const STEP = 0.1;
const SIZES = [
  ['markerScale', 'markers'],
  ['photoScale', 'photos'],
  ['textScale', 'text'],
] as const;

/** Larger or smaller markers, round photos and names on the map. */
export function SizeControls({ heading = true }: { heading?: boolean }) {
  const { t } = useTranslation();
  const { settings, update } = useSettings();
  const changed = SIZES.some(([key]) => settings[key] !== 1);
  const step = (value: number, by: number) =>
    Math.round(Math.min(SCALE_MAX, Math.max(SCALE_MIN, value + by)) * 10) / 10;

  return (
    <View style={styles.sizes}>
      {heading && <AppText variant="heading">{t('app.sizes.title')}</AppText>}
      {SIZES.map(([key, name]) => {
        const label = t(`app.sizes.${name}`);
        return (
          <View key={key} style={styles.row}>
            <AppText style={styles.label}>{label}</AppText>
            <Button
              small
              pill
              iconOnly
              icon="minus"
              label={`${label}: ${t('app.sizes.smaller')}`}
              disabled={settings[key] <= SCALE_MIN}
              onPress={() => update({ [key]: step(settings[key], -STEP) })}
            />
            <AppText style={styles.value} accessibilityLiveRegion="polite">
              {Math.round(settings[key] * 100)}%
            </AppText>
            <Button
              small
              pill
              iconOnly
              icon="plus"
              label={`${label}: ${t('app.sizes.larger')}`}
              disabled={settings[key] >= SCALE_MAX}
              onPress={() => update({ [key]: step(settings[key], STEP) })}
            />
          </View>
        );
      })}
      {changed && (
        <Button
          small
          pill
          label={t('app.sizes.reset')}
          onPress={() => update({ markerScale: 1, photoScale: 1, textScale: 1 })}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sizes: { gap: space.s },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  label: { flex: 1 },
  value: { minWidth: 48, textAlign: 'center', fontVariant: ['tabular-nums'], fontWeight: '700' },
});
