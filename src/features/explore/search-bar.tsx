import type { Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { countActiveFilters, type Filters } from '@/domain/filters';
import { radius, space, TOUCH_TARGET, useTheme } from '@/theme';

type Props = {
  filters: Filters;
  onChange: (filters: Filters) => void;
  filtersOpen: boolean;
  onToggleFilters: () => void;
  inputRef?: Ref<React.ComponentRef<typeof TextInput>>;
  /** Keyboard hint shown on desktop. */
  shortcut?: string;
  onFocus?: () => void;
  onSubmit?: () => void;
};

export function SearchBar({
  filters,
  onChange,
  filtersOpen,
  onToggleFilters,
  inputRef,
  shortcut,
  onFocus,
  onSubmit,
}: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const active = countActiveFilters(filters);

  return (
    <View
      style={[
        styles.search,
        { backgroundColor: theme.surface, borderColor: theme.border, boxShadow: theme.shadow },
      ]}>
      <Icon name="search" color={theme.textMuted} />
      <TextInput
        ref={inputRef}
        accessibilityLabel={t('app.explore.searchLabel')}
        placeholder={
          shortcut
            ? t('app.explore.searchShortcut', { key: shortcut })
            : t('app.explore.searchPlaceholder')
        }
        placeholderTextColor={theme.textMuted}
        value={filters.query}
        onChangeText={(query) => onChange({ ...filters, query })}
        onFocus={onFocus}
        onSubmitEditing={onSubmit}
        autoCorrect={false}
        returnKeyType="search"
        style={[styles.input, { color: theme.text }]}
      />
      {filters.query !== '' && (
        <Button
          label={t('app.explore.clearSearch')}
          icon="close"
          iconOnly
          pill
          small
          variant="ghost"
          onPress={() => onChange({ ...filters, query: '' })}
        />
      )}
      <View style={[styles.divider, { backgroundColor: theme.border }]} />
      <View>
        <Button
          label={
            active > 0
              ? t('app.explore.filtersCount', { number: active })
              : t('app.explore.filters')
          }
          icon="filter"
          iconOnly
          pill
          small
          variant="ghost"
          selected={filtersOpen}
          onPress={onToggleFilters}
        />
        {active > 0 && (
          <View style={[styles.badge, { backgroundColor: theme.primary, borderColor: theme.surface }]} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    paddingLeft: space.l,
    paddingRight: space.s,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
  },
  // minWidth lets the field shrink next to the icons on narrow screens.
  input: { flex: 1, minWidth: 0, minHeight: TOUCH_TARGET + 2, fontSize: 16 },
  divider: { width: 1, height: 24 },
  badge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 2,
    pointerEvents: 'none',
  },
});
