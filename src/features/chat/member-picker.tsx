/** Search and pick several people. */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, TextInput, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Icon } from '@/components/icon';
import { Tappable } from '@/components/tappable';
import { rankKey } from '@/data/remote/profile';
import { tick } from '@/services/haptics';
import { radius, space, useTheme } from '@/theme';

import { RankBadge } from './message-bubble';
import { fold } from './model';
import { Avatar, NO_OUTLINE } from './parts';
import type { Member } from './protocol';

export function MemberPicker({
  people,
  selected,
  onChange,
}: {
  people: Member[];
  selected: number[];
  onChange: (selected: number[]) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const sorted = useMemo(
    () => [...people].sort((a, b) => a.username.localeCompare(b.username)),
    [people],
  );
  const needle = fold(query.trim());
  const shown = needle ? sorted.filter((p) => fold(p.username).includes(needle)) : sorted;
  const chosen = sorted.filter((p) => selected.includes(p.userId));

  const toggle = (id: number) => {
    tick();
    onChange(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);
  };

  return (
    <View style={styles.picker}>
      {chosen.length > 0 && (
        <View style={styles.chips}>
          {chosen.map((person) => (
            <Tappable
              key={person.userId}
              accessibilityRole="button"
              accessibilityLabel={t('app.chat.removeMember', { username: person.username })}
              onPress={() => toggle(person.userId)}
              style={[styles.chip, { backgroundColor: theme.surfaceMuted }]}>
              <Avatar name={person.username} size={22} />
              <AppText variant="small" style={styles.strong}>
                {person.username}
              </AppText>
              <Icon name="close" color={theme.textMuted} size={14} />
            </Tappable>
          ))}
        </View>
      )}
      <View style={[styles.search, { backgroundColor: theme.surfaceMuted }]}>
        <Icon name="search" color={theme.textMuted} size={18} />
        <TextInput
          accessibilityLabel={t('chat.create_group.steps.1.search')}
          placeholder={t('chat.create_group.steps.1.search')}
          placeholderTextColor={theme.textMuted}
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          autoCapitalize="none"
          style={[styles.input, NO_OUTLINE, { color: theme.text }]}
        />
      </View>
      {shown.length === 0 && <AppText muted>{t('chat.create_group.steps.1.no_members')}</AppText>}
      <View>
        {shown.map((person) => {
          const on = selected.includes(person.userId);
          const rank = rankKey(person.rank);
          return (
            <Tappable
              key={person.userId}
              accessibilityRole="checkbox"
              accessibilityLabel={person.username}
              accessibilityState={{ checked: on }}
              aria-checked={on}
              pressScale={0.99}
              onPress={() => toggle(person.userId)}
              style={styles.person}>
              <Avatar name={person.username} size={38} />
              <AppText numberOfLines={1} style={styles.name}>
                {person.username}
              </AppText>
              {rank && <RankBadge label={t(rank)} strong={person.rank === 10} />}
              <View
                style={[
                  styles.box,
                  {
                    backgroundColor: on ? theme.primary : 'transparent',
                    borderColor: on ? theme.primary : theme.textMuted,
                  },
                ]}>
                {on && <Icon name="check" color={theme.onPrimary} size={16} />}
              </View>
            </Tappable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { gap: space.s },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 34,
    paddingLeft: 6,
    paddingRight: space.s,
    borderRadius: 17,
    overflow: 'hidden',
  },
  strong: { fontWeight: '600' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    paddingHorizontal: space.m,
    borderRadius: radius.m,
    minHeight: 42,
  },
  input: { flex: 1, minWidth: 0, fontSize: 16 },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    minHeight: 52,
    paddingHorizontal: space.xs,
    borderRadius: radius.m,
    overflow: 'hidden',
  },
  name: { flex: 1, fontWeight: '600' },
  box: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
