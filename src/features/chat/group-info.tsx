/** About a conversation: its members and what you may change, by the old app's rules. */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Icon, type IconName } from '@/components/icon';
import { Tappable } from '@/components/tappable';
import { rankKey } from '@/data/remote/profile';
import { tick } from '@/services/haptics';
import { radius, space, useTheme } from '@/theme';

import { useChatStore } from './chat-provider';
import { fullTime } from './format';
import { MemberPicker } from './member-picker';
import { RankBadge } from './message-bubble';
import {
  canDeleteGroup,
  canManage,
  canRemoveMember,
  hasProfile,
  kindOf,
} from './model';
import { Avatar, ConfirmDialog, IconButton, useEscape } from './parts';
import { STATUS, type Group, type Member } from './protocol';

export const KIND_LABELS = {
  public: 'chat.create_group.steps.0.public',
  private: 'app.chat.private',
  support: 'chat.groups.support',
} as const;

type Confirm = {
  title: string;
  message: string;
  label: string;
  danger?: boolean;
  run: () => Promise<unknown>;
};

export function GroupInfo({
  group,
  wide,
  onClose,
  onGone,
  onProfile,
}: {
  group: Group;
  wide: boolean;
  onClose: () => void;
  /** The conversation was left or deleted. */
  onGone: () => void;
  onProfile: (userId: number, username: string) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const store = useChatStore();
  const { me } = store;
  const [members, setMembers] = useState<Member[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [candidates, setCandidates] = useState<Member[] | null | 'closed'>('closed');
  const [selected, setSelected] = useState<number[]>([]);
  const [adding, setAdding] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [attempt, setAttempt] = useState(0);
  const picking = candidates !== 'closed';
  const kind = kindOf(group);
  const manage = canManage(group, me);
  const canAdd = manage && group.active;

  useEffect(() => {
    let cancelled = false;
    store.members(group.id).then(
      (list) => {
        if (cancelled) return;
        setMembers(list);
        setFailed(false);
      },
      () => !cancelled && setFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, [store, group.id, attempt]);
  const load = () => {
    setFailed(false);
    setAttempt((a) => a + 1);
  };

  const closePicker = () => {
    setCandidates('closed');
    setSelected([]);
    setAdding('idle');
  };
  useEscape(true, picking ? closePicker : onClose);

  const openPicker = () => {
    setCandidates(null);
    store.candidates(group.id).then(
      (list) =>
        setCandidates(
          list.filter((c) => c.userId !== me.id && !members?.some((m) => m.userId === c.userId)),
        ),
      () => {
        closePicker();
        setFailed(true);
      },
    );
  };

  const add = async () => {
    setAdding('busy');
    try {
      await store.invite(group.id, selected, []);
      tick('success');
      closePicker();
      load();
    } catch {
      setAdding('failed');
    }
  };

  const actions: { icon: IconName; label: string; danger?: boolean; confirm: Confirm }[] = [
    {
      icon: group.isPublic ? 'bellOff' : 'leave',
      label: t(
        group.isPublic
          ? 'chat.messages.menu.no_notifications'
          : 'chat.messages.menu.leave_group',
      ),
      confirm: {
        title: t(
          group.isPublic
            ? 'chat.messages.menu.no_notifications'
            : 'chat.messages.menu.leave_group',
        ),
        message: t(group.isPublic ? 'app.chat.muteConfirm' : 'app.chat.leaveConfirm'),
        label: t(group.isPublic ? 'app.chat.mute' : 'chat.messages.menu.leave_group'),
        danger: !group.isPublic,
        run: async () => {
          await store.leave(group.id);
          onGone();
        },
      },
    },
  ];
  if (manage) {
    const label = t(
      group.active ? 'chat.messages.menu.disable_group' : 'chat.messages.menu.enable_group',
    );
    actions.push({
      icon: group.active ? 'ban' : 'visited',
      label,
      confirm: {
        title: label,
        message: t(group.active ? 'app.chat.disableConfirm' : 'app.chat.enableConfirm'),
        label,
        run: () => store.setStatus(group.id, group.active ? STATUS.disabled : STATUS.active),
      },
    });
  }
  if (canDeleteGroup(group, me)) {
    actions.push({
      icon: 'trash',
      label: t('chat.messages.menu.delete_group'),
      danger: true,
      confirm: {
        title: t('chat.messages.menu.delete_group'),
        message: t('chat.messages.menu.delete_group_confirmation'),
        label: t('app.chat.delete'),
        danger: true,
        run: async () => {
          await store.setStatus(group.id, STATUS.deleted);
          onGone();
        },
      },
    });
  }

  const sorted = members && [...members].sort((a, b) => b.rank - a.rank || a.username.localeCompare(b.username));

  return (
    <View
      style={[
        styles.fill,
        { backgroundColor: wide ? theme.surface : theme.background },
        wide && [styles.side, { borderLeftColor: theme.border }],
      ]}>
      <View style={[styles.header, { paddingTop: wide ? space.s : insets.top + space.s }]}>
        <IconButton
          icon={picking || !wide ? 'back' : 'close'}
          label={t(picking || !wide ? 'app.common.back' : 'app.common.close')}
          onPress={picking ? closePicker : onClose}
        />
        <AppText variant="heading" numberOfLines={1} style={styles.flex}>
          {t(picking ? 'app.chat.addMembers' : 'app.chat.info')}
        </AppText>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          { paddingBottom: (wide ? 0 : insets.bottom) + space.xl },
        ]}>
        {picking ? (
          candidates === null ? (
            <ActivityIndicator color={theme.accent} />
          ) : (
            <>
              <AppText variant="small" muted>
                {t('chat.create_group.steps.1.subtitle')}
              </AppText>
              <MemberPicker people={candidates} selected={selected} onChange={setSelected} />
            </>
          )
        ) : (
          <>
            <View style={styles.hero}>
              <Avatar name={group.name} kind={kind} size={88} />
              <AppText variant="title" style={styles.center} selectable>
                {group.name}
              </AppText>
              {group.description !== '' && (
                <AppText muted style={styles.center} selectable>
                  {group.description}
                </AppText>
              )}
              <AppText variant="small" muted style={styles.center}>
                {[
                  t(KIND_LABELS[kind]),
                  group.active ? '' : t('chat.groups.status.disabled_title'),
                  fullTime(group.created),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </AppText>
            </View>

            <View style={[styles.card, { borderColor: theme.border }]}>
              {actions.map((action) => (
                <Tappable
                  key={action.icon}
                  accessibilityRole="button"
                  accessibilityLabel={action.label}
                  pressScale={0.99}
                  onPress={() => setConfirm(action.confirm)}
                  style={styles.action}>
                  <Icon name={action.icon} color={action.danger ? theme.danger : theme.accent} />
                  <AppText
                    style={[styles.flex, styles.strong, action.danger && { color: theme.danger }]}>
                    {action.label}
                  </AppText>
                </Tappable>
              ))}
            </View>

            <View style={styles.section}>
              <AppText variant="heading" style={styles.flex}>
                {t('chat.groups.users.title')}
                {members ? ` (${members.length})` : ''}
              </AppText>
              {canAdd && members && (
                <Button small pill icon="addUser" label={t('app.chat.add')} onPress={openPicker} />
              )}
            </View>
            {failed && (
              <View style={styles.error}>
                <AppText accessibilityRole="alert" style={{ color: theme.danger }}>
                  {t('chat.errors.Er is een fout opgetreden')}
                </AppText>
                <Button small label={t('app.common.retry')} onPress={load} />
              </View>
            )}
            {!sorted && !failed && <ActivityIndicator color={theme.accent} />}
            <View>
              {sorted?.map((member) => {
                const rank = rankKey(member.rank);
                return (
                  <View key={member.userId} style={styles.memberRow}>
                    <Tappable
                      accessibilityRole="button"
                      accessibilityLabel={t('chat.messages.contextmenu.profile', {
                        username: member.username,
                      })}
                      disabled={!hasProfile(member.userId)}
                      pressScale={0.99}
                      onPress={() => onProfile(member.userId, member.username)}
                      style={styles.member}>
                      <Avatar name={member.username} size={36} bot={!hasProfile(member.userId)} />
                      <AppText numberOfLines={1} style={styles.memberName}>
                        {member.username}
                        {member.userId === me.id ? ` (${t('app.chat.you')})` : ''}
                      </AppText>
                      {rank && <RankBadge label={t(rank)} strong={member.rank === 10} />}
                    </Tappable>
                    {canRemoveMember(group, member, me) && (
                      <IconButton
                        icon="removeUser"
                        label={t('app.chat.removeMember', { username: member.username })}
                        color={theme.danger}
                        size={36}
                        onPress={() =>
                          setConfirm({
                            title: t('app.chat.removeMember', { username: member.username }),
                            message: t('chat.groups.users.count_to_delete', { delete: 1 }),
                            label: t('app.chat.remove'),
                            danger: true,
                            run: async () => {
                              await store.invite(group.id, [], [member.userId]);
                              load();
                            },
                          })
                        }
                      />
                    )}
                  </View>
                );
              })}
            </View>
          </>
        )}
      </ScrollView>

      {picking && (
        <View
          style={[
            styles.footer,
            { borderTopColor: theme.border, paddingBottom: (wide ? 0 : insets.bottom) + space.s },
          ]}>
          {adding === 'failed' && (
            <AppText accessibilityRole="alert" variant="small" style={{ color: theme.danger }}>
              {t('chat.errors.Er is een fout opgetreden')}
            </AppText>
          )}
          {selected.length > 0 && (
            <AppText variant="small" muted>
              {t('chat.groups.users.count_to_add', { add: selected.length })}
            </AppText>
          )}
          <Button
            variant="primary"
            icon="addUser"
            label={t('app.chat.addMembers')}
            disabled={selected.length === 0}
            loading={adding === 'busy'}
            onPress={add}
          />
        </View>
      )}

      {confirm && (
        <ConfirmDialog
          title={confirm.title}
          message={confirm.message}
          confirmLabel={confirm.label}
          danger={confirm.danger}
          onConfirm={confirm.run}
          onClose={() => setConfirm(null)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  side: { borderLeftWidth: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    paddingHorizontal: space.s,
    paddingBottom: space.s,
  },
  content: { paddingHorizontal: space.l, gap: space.m },
  hero: { alignItems: 'center', gap: space.s },
  center: { textAlign: 'center' },
  card: { borderWidth: 1, borderRadius: radius.m, overflow: 'hidden' },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    minHeight: 50,
    paddingHorizontal: space.m,
  },
  strong: { fontWeight: '600' },
  section: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 40 },
  error: { gap: space.s, alignItems: 'flex-start' },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  member: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    minHeight: 50,
    borderRadius: radius.m,
    overflow: 'hidden',
  },
  memberName: { flex: 1, fontWeight: '600' },
  footer: {
    gap: space.s,
    borderTopWidth: 1,
    paddingHorizontal: space.l,
    paddingTop: space.s,
  },
});
