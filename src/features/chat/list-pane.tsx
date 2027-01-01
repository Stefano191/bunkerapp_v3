/** The conversations: search, filters, previews and unread counts. */
import { router, usePathname } from 'expo-router';
import { memo, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FlatList,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { Icon } from '@/components/icon';
import { StateView } from '@/components/state-view';
import { Tappable } from '@/components/tappable';
import { radius, space, useTheme, WIDE_BREAKPOINT } from '@/theme';

import { useChat, useChatStore } from './chat-provider';
import { listTime } from './format';
import { FILTERS, filterGroups, kindOf, type Filter } from './model';
import { Avatar, closeChat, ConnectionBanner, IconButton, NO_OUTLINE, UnreadBadge } from './parts';
import type { Group } from './protocol';

type Item =
  | { type: 'help' }
  | { type: 'group'; group: Group }
  | { type: 'deactivated'; count: number };

const FILTER_LABELS: Record<Filter, string> = {
  all: 'app.chat.filters.all',
  unread: 'app.chat.filters.unread',
  public: 'app.chat.filters.groups',
  private: 'app.chat.filters.private',
  support: 'app.chat.filters.support',
};

export function openConversation(id: number, replace: boolean) {
  const href = { pathname: '/chat/[id]', params: { id: String(id) } } as const;
  if (replace) router.replace(href);
  else router.push(href);
}

export function ListPane({ selected }: { selected?: number }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const wide = useWindowDimensions().width >= WIDE_BREAKPOINT;
  const pathname = usePathname();
  const store = useChatStore();
  const groups = useChat((s) => s.groups);
  const failed = useChat((s) => s.groupsFailed);
  const connection = useChat((s) => s.connection);
  const drafts = useChat((s) => s.drafts);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [showDeactivated, setShowDeactivated] = useState(false);

  const found = useMemo(() => filterGroups(groups ?? [], filter, query), [groups, filter, query]);
  const expanded = showDeactivated || query.trim() !== '';
  const items = useMemo<Item[]>(() => {
    const list: Item[] = [];
    if (!query.trim() && (filter === 'all' || filter === 'support')) list.push({ type: 'help' });
    list.push(...found.active.map((group) => ({ type: 'group' as const, group })));
    if (found.deactivated.length > 0) {
      list.push({ type: 'deactivated', count: found.deactivated.length });
      if (expanded) {
        list.push(...found.deactivated.map((group) => ({ type: 'group' as const, group })));
      }
    }
    return list;
  }, [found, filter, query, expanded]);
  const unreadChats = useMemo(
    () => filterGroups(groups ?? [], 'unread', '').active.length,
    [groups],
  );

  // From a conversation or the new-chat form, another one takes its place.
  const replace = wide && pathname !== '/chat';
  const create = (type?: 'support') => {
    const href = { pathname: '/chat/new', params: type ? { type } : {} } as const;
    if (replace) router.replace(href);
    else router.push(href);
  };

  const empty = found.active.length === 0 && found.deactivated.length === 0;

  const chips = FILTERS.map((value) => {
    const on = filter === value;
    return (
      <Tappable
        key={value}
        accessibilityRole="button"
        accessibilityLabel={t(FILTER_LABELS[value])}
        accessibilityState={{ selected: on }}
        aria-pressed={on}
        hitSlop={4}
        onDark={on}
        onPress={() => setFilter(value)}
        style={[
          styles.chip,
          {
            backgroundColor: on ? theme.primary : 'transparent',
            borderColor: on ? theme.primary : theme.border,
          },
        ]}>
        <AppText style={[styles.chipText, { color: on ? theme.onPrimary : theme.text }]}>
          {t(FILTER_LABELS[value])}
        </AppText>
        {value === 'unread' && unreadChats > 0 && (
          <AppText style={[styles.chipCount, { color: on ? theme.onPrimary : theme.accent }]}>
            {unreadChats}
          </AppText>
        )}
      </Tappable>
    );
  });

  return (
    <View style={[styles.fill, { backgroundColor: wide ? theme.surface : theme.background }]}>
      <View style={[styles.header, { paddingTop: wide ? space.m : insets.top + space.s }]}>
        <AppText variant="title" style={styles.title}>
          {t('chat.title')}
        </AppText>
        <IconButton
          icon="compose"
          label={t('app.chat.newChat')}
          onPress={() => create()}
          color={theme.accent}
          background={theme.surfaceMuted}
        />
        {!wide && <IconButton icon="close" label={t('app.common.close')} onPress={closeChat} />}
      </View>

      <View
        style={[
          styles.search,
          { backgroundColor: theme.surfaceMuted, borderColor: searching ? theme.accent : 'transparent' },
        ]}>
        <Icon name="search" color={theme.textMuted} size={18} />
        <TextInput
          accessibilityLabel={t('app.chat.search')}
          placeholder={t('app.chat.search')}
          placeholderTextColor={theme.textMuted}
          value={query}
          onChangeText={setQuery}
          onFocus={() => setSearching(true)}
          onBlur={() => setSearching(false)}
          autoCorrect={false}
          returnKeyType="search"
          style={[styles.searchInput, NO_OUTLINE, { color: theme.text }]}
        />
        {query !== '' && (
          <IconButton
            icon="close"
            label={t('app.chat.clearSearch')}
            onPress={() => setQuery('')}
            size={32}
            color={theme.textMuted}
          />
        )}
      </View>

      {wide ? (
        // A mouse cannot easily scroll sideways, so they wrap.
        <View style={[styles.chips, styles.wrap]}>{chips}</View>
      ) : (
        <View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
            keyboardShouldPersistTaps="handled">
            {chips}
          </ScrollView>
        </View>
      )}

      <ConnectionBanner />

      {groups === null ? (
        failed || connection === 'refused' ? (
          <StateView
            title={t('chat.errors.Er is een fout opgetreden')}
            action={{
              label: t('app.common.retry'),
              onPress: connection === 'online' ? store.refresh : store.retryConnection,
            }}
          />
        ) : (
          <Skeleton />
        )
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => (item.type === 'group' ? String(item.group.id) : item.type)}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          initialNumToRender={14}
          windowSize={9}
          contentContainerStyle={[
            styles.list,
            { paddingBottom: (wide ? 0 : insets.bottom) + space.l },
          ]}
          ListFooterComponent={
            <>
              {empty && (
                <View style={styles.empty}>
                  <Icon name="chat" color={theme.textMuted} size={36} />
                  <AppText style={styles.center}>{t('app.chat.noChats')}</AppText>
                  {(query !== '' || filter !== 'all') && (
                    <AppText variant="small" muted style={styles.center}>
                      {t('app.chat.noChatsHint')}
                    </AppText>
                  )}
                </View>
              )}
            </>
          }
          renderItem={({ item }) =>
            item.type === 'help' ? (
              <HelpRow onPress={() => create('support')} />
            ) : item.type === 'deactivated' ? (
              <Tappable
                accessibilityRole="button"
                accessibilityLabel={t('app.chat.deactivated')}
                accessibilityState={{ expanded }}
                aria-expanded={expanded}
                onPress={() => setShowDeactivated(!showDeactivated)}
                style={[styles.section, { borderTopColor: theme.border }]}>
                <Icon name="ban" color={theme.textMuted} size={16} />
                <AppText variant="small" muted style={styles.sectionText}>
                  {t('app.chat.deactivated')} · {item.count}
                </AppText>
                <Icon name={expanded ? 'collapse' : 'expand'} color={theme.textMuted} size={18} />
              </Tappable>
            ) : (
              <GroupRow
                group={item.group}
                selected={item.group.id === selected}
                draft={item.group.id === selected ? undefined : drafts[item.group.id]}
                onPress={() => openConversation(item.group.id, replace)}
              />
            )
          }
        />
      )}
    </View>
  );
}

function HelpRow({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={t('chat.groups.get_help')}
      onPress={onPress}
      pressScale={0.99}
      style={styles.row}>
      <View style={[styles.helpIcon, { backgroundColor: theme.primary }]}>
        <Icon name="lifebuoy" color={theme.onPrimary} size={22} />
      </View>
      <View style={styles.fill}>
        <AppText style={[styles.name, { color: theme.accent }]}>{t('chat.groups.get_help')}</AppText>
        <AppText variant="small" muted numberOfLines={1}>
          {t('app.chat.helpHint')}
        </AppText>
      </View>
    </Tappable>
  );
}

const GroupRow = memo(function GroupRow({
  group,
  selected,
  draft,
  onPress,
}: {
  group: Group;
  selected: boolean;
  draft?: string;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const unread = group.unread > 0;
  const kind = kindOf(group);
  const time = listTime(group.lastAt, t);
  const photos = !draft && group.lastPictures > 0;
  const preview =
    draft ?? (group.lastText.replace(/\s+/g, ' ') || (photos ? t('app.chat.photo') : ''));
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={[
        group.name,
        unread ? t('app.chat.unreadCount', { count: group.unread }) : '',
        preview,
        time,
      ]
        .filter(Boolean)
        .join(', ')}
      accessibilityState={{ selected }}
      aria-current={selected ? 'true' : undefined}
      onPress={onPress}
      pressScale={0.99}
      style={[styles.row, selected && { backgroundColor: theme.surfaceMuted }]}>
      {selected && <View style={[styles.marker, { backgroundColor: theme.primary }]} />}
      <View style={!group.active && styles.faded}>
        <Avatar name={group.name} kind={kind} size={48} />
      </View>
      <View style={styles.fill}>
        <View style={styles.line}>
          <AppText
            numberOfLines={1}
            style={[styles.name, styles.fill, !group.active && { color: theme.textMuted }]}>
            {group.name}
          </AppText>
          <AppText style={[styles.time, { color: unread ? theme.accent : theme.textMuted }]}>
            {time}
          </AppText>
        </View>
        <View style={styles.line}>
          {photos && <Icon name="photo" color={theme.textMuted} size={15} />}
          <AppText
            variant="small"
            numberOfLines={1}
            style={[
              styles.fill,
              { color: unread ? theme.text : theme.textMuted },
              unread && styles.strong,
              !preview && styles.italic,
            ]}>
            {draft !== undefined && (
              <AppText variant="small" style={[styles.strong, { color: theme.accent }]}>
                {t('app.chat.draft')}{' '}
              </AppText>
            )}
            {preview || t('app.chat.noMessagesYet')}
          </AppText>
          {unread && <UnreadBadge count={group.unread} />}
        </View>
      </View>
    </Tappable>
  );
});

/** Placeholder rows while the list is read. */
function Skeleton() {
  const { t } = useTranslation();
  const theme = useTheme();
  const block = { backgroundColor: theme.surfaceMuted };
  return (
    <View accessibilityLabel={t('app.common.loading')} role="progressbar" style={styles.list}>
      {[0.7, 0.5, 0.8, 0.6, 0.75, 0.55].map((width, i) => (
        <View key={i} style={styles.row}>
          <View style={[styles.helpIcon, block]} />
          <View style={[styles.fill, { gap: space.s }]}>
            <View style={[styles.skeletonLine, block, { width: `${width * 100}%` }]} />
            <View style={[styles.skeletonLine, block, { width: `${width * 60}%`, height: 10 }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    paddingHorizontal: space.m,
    paddingBottom: space.s,
  },
  title: { flex: 1, fontSize: 28, lineHeight: 34, fontWeight: '800', paddingLeft: space.xs },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    marginHorizontal: space.m,
    paddingLeft: space.m,
    paddingRight: space.xs,
    borderRadius: radius.m,
    borderWidth: 1,
    minHeight: 42,
  },
  searchInput: { flex: 1, minWidth: 0, fontSize: 16, paddingVertical: space.s },
  chips: { gap: space.s, paddingHorizontal: space.m, paddingVertical: space.s },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 34,
    paddingHorizontal: space.m,
    borderRadius: 17,
    borderWidth: 1,
    overflow: 'hidden',
  },
  chipText: { fontSize: 14, lineHeight: 18, fontWeight: '600' },
  chipCount: { fontSize: 13, lineHeight: 18, fontWeight: '800' },
  list: { paddingHorizontal: space.s },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    minHeight: 72,
    paddingHorizontal: space.s,
    paddingVertical: space.s,
    borderRadius: radius.m,
    overflow: 'hidden',
  },
  marker: { position: 'absolute', left: 0, top: 18, bottom: 18, width: 3, borderRadius: 2 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontSize: 16, lineHeight: 22, fontWeight: '700' },
  time: { fontSize: 12, lineHeight: 16 },
  strong: { fontWeight: '600' },
  italic: { fontStyle: 'italic' },
  faded: { opacity: 0.55 },
  helpIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    minHeight: 48,
    marginTop: space.s,
    paddingHorizontal: space.m,
    borderTopWidth: 1,
  },
  sectionText: { flex: 1, fontWeight: '700' },
  empty: { alignItems: 'center', gap: space.s, padding: space.xl },
  center: { textAlign: 'center' },
  skeletonLine: { height: 13, borderRadius: 6 },
});
