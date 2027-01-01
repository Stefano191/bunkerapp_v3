import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import {
  countActiveFilters,
  EMPTY_FILTERS,
  toggleValue,
  type Filters,
  type SavedFilter,
} from '@/domain/filters';
import { PLACE_TYPES, warKey, WARS } from '@/domain/live-map';
import { TextField } from '@/features/contributions/common';
import { useBuilders } from '@/state/countries';
import { space, useTheme } from '@/theme';

type Props = { filters: Filters; onChange: (filters: Filters) => void };

/** The most used filters as one swipeable row of chips above the phone map. */
export function QuickFilters({ filters, onChange }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={styles.quick}
      contentContainerStyle={styles.quickContent}>
      {PLACE_TYPES.map(({ value, key, color }) => {
        const selected = filters.types.includes(value);
        return (
          <Button
            key={key}
            pill
            small
            dot={selected ? theme.onPrimary : color}
            label={t(key)}
            selected={selected}
            onPress={() => onChange({ ...filters, types: toggleValue(filters.types, value) })}
          />
        );
      })}
    </ScrollView>
  );
}

export function FilterPanel({
  filters,
  onChange,
  embedded,
}: Props & {
  /** Inside a dialog that scrolls and has its own reset button. */
  embedded?: boolean;
}) {
  const { t } = useTranslation();
  const saved: { value: SavedFilter; label: string }[] = [
    { value: 'visited', label: t('app.saved.visited') },
    { value: 'unvisited', label: t('app.explore.notVisited') },
  ];
  const clean = countActiveFilters(filters) === 0 && filters.query === '';
  const [builderSearch, setBuilderSearch] = useState('');
  const builders = useBuilders(builderSearch);

  const groups = (
    <>
      <Group title={t('map_filter_popup.items.type')}>
        {PLACE_TYPES.map(({ value, key, color }) => (
          <Button
            key={key}
            pill
            small
            dot={color}
            label={t(key)}
            selected={filters.types.includes(value)}
            onPress={() => onChange({ ...filters, types: toggleValue(filters.types, value) })}
          />
        ))}
      </Group>
      <Group title={t('map_filter_popup.items.war')}>
        {WARS.map((war) => (
          <Button
            key={war}
            pill
            small
            label={t(warKey(war) as 'default.wars.WWII')}
            selected={filters.wars.includes(war)}
            onPress={() => onChange({ ...filters, wars: toggleValue(filters.wars, war) })}
          />
        ))}
      </Group>
      <Group title={t('app.explore.myPlaces')}>
        {saved.map(({ value, label }) => (
          <Button
            key={value}
            pill
            small
            label={label}
            selected={filters.saved === value}
            onPress={() => onChange({ ...filters, saved: filters.saved === value ? 'all' : value })}
          />
        ))}
      </Group>
      {/* Last, as it is by far the longest. */}
      <Group title={t('map_filter_popup.items.builder')}>
        <View style={styles.search}>
          <TextField
            label={t('new_location.picker.steps.3.builder.title')}
            value={builderSearch}
            autoCorrect={false}
            onChangeText={setBuilderSearch}
          />
        </View>
        {builders.map(({ code, label }) => (
          <Button
            key={code}
            pill
            small
            flag={code}
            label={label}
            selected={filters.builders.includes(code)}
            onPress={() => onChange({ ...filters, builders: toggleValue(filters.builders, code) })}
          />
        ))}
      </Group>
    </>
  );

  if (embedded) return <View style={styles.embedded}>{groups}</View>;
  return (
    <ScrollView style={styles.fit} contentContainerStyle={styles.content}>
      {groups}
      <Button
        label={t('app.explore.resetFilters')}
        disabled={clean}
        onPress={() => onChange(EMPTY_FILTERS)}
      />
    </ScrollView>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.group}>
      <AppText variant="small" muted style={styles.title}>
        {title}
      </AppText>
      <View style={styles.wrap}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.m, gap: space.l },
  fit: { flexGrow: 0 },
  embedded: { gap: space.l },
  quick: { flexGrow: 0 },
  quickContent: { gap: space.s, paddingHorizontal: space.m, paddingBottom: space.xs },
  group: { gap: space.s },
  title: { fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  search: { width: '100%' },
});
