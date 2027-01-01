/** One conversation: header, messages, composer and the actions on them. */
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInRight, ZoomIn, ZoomOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { StateView } from '@/components/state-view';
import { Tappable } from '@/components/tappable';
import { useBackHandler } from '@/features/explore/use-back-handler';
import { PhotoViewer } from '@/features/photos/viewer';
import { useFileDrop } from '@/features/uploads/use-file-drop';
import { tick } from '@/services/haptics';
import { useSession } from '@/state/session';
import { radius, space, useTheme, WIDE_BREAKPOINT } from '@/theme';

import { useChat, useChatStore, useConversation } from './chat-provider';
import { Composer, type Editing } from './composer';
import { dayLabel, fullTime } from './format';
import { GroupInfo, KIND_LABELS } from './group-info';
import { openConversation } from './list-pane';
import {
  chatPictureUrl,
  MessageBubble,
  PendingBubble,
  type BubbleActions,
  type Point,
} from './message-bubble';
import { MessageList, type MessageListHandle } from './message-list';
import { MessageMenu, type MenuAction } from './message-menu';
import {
  buildRows,
  canChangeMessage,
  canManage,
  canMessageUser,
  findPrivateChat,
  hasProfile,
  kindOf,
  type Row,
} from './model';
import {
  Avatar,
  closeChat,
  ConfirmDialog,
  ConnectionBanner,
  finePointer,
  IconButton,
} from './parts';
import { STATUS, type Message, type Picture } from './protocol';
import type { Pending } from './store';

/** The info panel sits beside the messages only when there is room for both. */
const ROOM_FOR_PANEL = 1250;

type ListRow = Row | { type: 'pending'; key: string; pending: Pending; first: boolean; last: boolean };

export function Conversation({ groupId }: { groupId: number }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE_BREAKPOINT;
  const store = useChatStore();
  const { me } = store;
  const { api } = useSession();
  const conversation = useConversation(groupId);
  const listed = useChat((s) => s.groups?.find((g) => g.id === groupId));
  const group = listed ?? conversation.group;
  const fine = finePointer();

  const [info, setInfo] = useState(false);
  const [menu, setMenu] = useState<{ message: Message; point?: Point } | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<Message | null>(null);
  const [activating, setActivating] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const [awaySince, setAwaySince] = useState<number | null>(null);
  const [noticeClosed, setNoticeClosed] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const list = useRef<MessageListHandle>(null);
  const body = useRef<ComponentRef<typeof View>>(null);
  const frame = useRef<ComponentRef<typeof View>>(null);
  const [top, setTop] = useState(0);

  useEffect(() => store.open(groupId), [store, groupId]);

  const leave = useCallback(() => router.dismissTo('/chat'), []);

  // Left or deleted, here or elsewhere: back to the list.
  const wasListed = useRef(false);
  useEffect(() => {
    if (listed) wasListed.current = true;
    else if (wasListed.current) {
      wasListed.current = false;
      leave();
    }
  }, [listed, leave]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 1600);
    return () => clearTimeout(timer);
  }, [toast]);

  useBackHandler(
    useCallback(() => {
      if (info) setInfo(false);
      else if (editing) setEditing(null);
      else return false;
      return true;
    }, [info, editing]),
  );

  const dropping = useFileDrop(body, (assets) => {
    if (group?.active !== false) store.attach(groupId, assets);
  });

  const { messages, pending, pictures, unreadFrom } = conversation;
  const rows = useMemo<ListRow[]>(() => {
    const built = buildRows(messages, me, unreadFrom);
    if (pending.length === 0) return built;
    const ownRun = messages[0]?.userId === me.id;
    const waiting = pending.map(
      (p, i): ListRow => ({
        type: 'pending',
        key: `p${p.key}`,
        pending: p,
        first: i === 0 && !ownRun,
        last: i === pending.length - 1,
      }),
    );
    const [newest, ...rest] = built;
    return [
      ...waiting.reverse(),
      ...(newest?.type === 'message' && ownRun ? [{ ...newest, last: false }, ...rest] : built),
    ];
  }, [messages, pending, me, unreadFrom]);

  const byMessage = useMemo(() => {
    const map = new Map<number, Picture[]>();
    for (const picture of pictures) {
      const group = map.get(picture.messageId);
      if (group) group.push(picture);
      else map.set(picture.messageId, [picture]);
    }
    return map;
  }, [pictures]);

  const viewerPictures = useMemo(
    () => (viewing === null ? [] : [...pictures].sort((a, b) => a.messageId - b.messageId)),
    [pictures, viewing],
  );

  if (!api) return null;

  const openProfile = (userId: number, username: string) => {
    if (!hasProfile(userId)) return;
    if (userId === me.id) router.push('/profile');
    else {
      router.push({
        pathname: '/profile/user/[userId]',
        params: { userId: String(userId), username },
      });
    }
  };

  const messageUser = (message: Message) => {
    const existing = findPrivateChat(store.getState().groups ?? [], me.username, message.username);
    if (existing) return openConversation(existing.id, wide);
    const href = {
      pathname: '/chat/new',
      params: { user: String(message.userId), username: message.username },
    } as const;
    if (wide) router.replace(href);
    else router.push(href);
  };

  const copy = async (message: Message) => {
    try {
      await Clipboard.setStringAsync(message.text);
      tick();
      setToast(t('chat.messages.contextmenu.copy_message_success'));
    } catch {
      setToast(t('chat.messages.contextmenu.copy_message_error'));
    }
  };

  const edit = (message: Message) => {
    setEditing({ id: message.id, text: message.text, hasPictures: byMessage.has(message.id) });
  };

  const quickActions = (message: Message): BubbleActions => {
    const change = canChangeMessage(message, me);
    return {
      copy: message.text ? () => copy(message) : undefined,
      edit: change ? () => edit(message) : undefined,
      remove: change ? () => setDeleting(message) : undefined,
    };
  };

  const menuActions = (message: Message): MenuAction[] => {
    const { username, userId } = message;
    const quick = quickActions(message);
    const actions: (MenuAction | false | undefined)[] = [
      hasProfile(userId) && {
        key: 'profile',
        icon: 'account',
        label: t('chat.messages.contextmenu.profile', { username }),
        onPress: () => openProfile(userId, username),
      },
      canMessageUser(userId, me) && {
        key: 'message',
        icon: 'chat',
        label: t('chat.messages.contextmenu.send_message', { username }),
        onPress: () => messageUser(message),
      },
      quick.copy && {
        key: 'copy',
        icon: 'copy',
        label: t('chat.messages.contextmenu.copy_message'),
        onPress: quick.copy,
      },
      quick.edit && {
        key: 'edit',
        icon: 'edit',
        label: t('chat.messages.contextmenu.edit.title'),
        onPress: quick.edit,
      },
      quick.remove && {
        key: 'delete',
        icon: 'trash',
        label: t('app.chat.delete'),
        danger: true,
        onPress: quick.remove,
      },
    ];
    return actions.filter((a): a is MenuAction => Boolean(a));
  };

  const openMenu = (message: Message, point?: Point) => {
    if (!point) tick();
    setMenu({ message, point });
  };

  const renderRow = (row: ListRow) => {
    if (row.type === 'day') {
      return (
        <View style={styles.day}>
          <View style={[styles.dayChip, { backgroundColor: theme.surfaceMuted }]}>
            <AppText style={[styles.dayText, { color: theme.textMuted }]}>
              {dayLabel(row.at, t)}
            </AppText>
          </View>
        </View>
      );
    }
    if (row.type === 'unread') {
      return (
        <View style={styles.unread}>
          <View style={[styles.rule, { backgroundColor: theme.accent }]} />
          <AppText style={[styles.dayText, { color: theme.accent }]}>
            {t('app.chat.newMessages')}
          </AppText>
          <View style={[styles.rule, { backgroundColor: theme.accent }]} />
        </View>
      );
    }
    if (row.type === 'pending') {
      return (
        <PendingBubble
          pending={row.pending}
          first={row.first}
          last={row.last}
          onRetry={(key) => store.retrySend(groupId, key)}
          onDiscard={(key) => store.discard(groupId, key)}
        />
      );
    }
    return (
      <MessageBubble
        message={row.message}
        own={row.own}
        first={row.first}
        last={row.last}
        pictures={byMessage.get(row.message.id)}
        api={api}
        fine={fine}
        highlighted={editing?.id === row.message.id || menu?.message.id === row.message.id}
        onMenu={openMenu}
        onPicture={setViewing}
        onProfile={(m) => openProfile(m.userId, m.username)}
        actions={quickActions}
      />
    );
  };

  const kind = group && kindOf(group);
  const missing = conversation.status === 'error' && messages.length === 0;
  const empty = conversation.status === 'ready' && rows.length === 0;
  const arrived =
    awaySince === null
      ? 0
      : messages.filter((m) => m.id > awaySince && m.userId !== me.id).length;
  const disabled = group !== null && !group.active && !editing;

  const start = (
    <View style={styles.start}>
      {conversation.loadingOlder ? (
        <ActivityIndicator color={theme.accent} />
      ) : conversation.olderFailed ? (
        <Button
          small
          pill
          icon="refresh"
          label={t('app.common.retry')}
          onPress={() => store.loadOlder(groupId, true)}
        />
      ) : conversation.complete && messages.length > 0 ? (
        <AppText variant="small" muted style={styles.center}>
          {t('chat.messages.end_of_messages')}
        </AppText>
      ) : null}
    </View>
  );

  const header = (
    <View
      style={[
        styles.header,
        {
          backgroundColor: theme.surface,
          borderBottomColor: theme.border,
          paddingTop: wide ? space.s : insets.top + space.s,
        },
      ]}>
      {!wide && <IconButton icon="back" label={t('app.common.back')} onPress={leave} />}
      {group && kind ? (
        <Tappable
          accessibilityRole="button"
          accessibilityLabel={t('app.chat.info')}
          accessibilityHint={group.name}
          pressScale={0.99}
          onPress={() => setInfo(!info)}
          style={styles.titleButton}>
          <Avatar name={group.name} kind={kind} size={40} />
          <View style={styles.titles}>
            <AppText accessibilityRole="header" numberOfLines={1} style={styles.name}>
              {group.name}
            </AppText>
            <AppText variant="small" muted numberOfLines={1} style={styles.subtitle}>
              {[t(KIND_LABELS[kind]), group.active ? '' : t('chat.groups.status.disabled_title')]
                .filter(Boolean)
                .join(' · ')}
            </AppText>
          </View>
        </Tappable>
      ) : (
        <View style={styles.titles} />
      )}
      {group && (
        <IconButton
          icon="info"
          label={t('chat.messages.menu.title')}
          selected={info}
          onPress={() => setInfo(!info)}
        />
      )}
      {wide && <IconButton icon="close" label={t('app.common.close')} onPress={closeChat} />}
    </View>
  );

  const panel = info && group && (
    <GroupInfo
      group={group}
      wide={wide}
      onClose={() => setInfo(false)}
      onGone={leave}
      onProfile={openProfile}
    />
  );
  const beside = wide && width >= ROOM_FOR_PANEL;

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <View
        ref={frame}
        style={styles.fill}
        // The keyboard is measured from the top of the screen.
        onLayout={() => frame.current?.measureInWindow?.((_x, y) => setTop(y))}>
        <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={top} style={styles.fill}>
          {header}
          <ConnectionBanner />
          {group?.active && group.isSupport && !noticeClosed && (
            <View style={[styles.notice, { backgroundColor: theme.surfaceMuted }]}>
              <Icon name="lifebuoy" color={theme.accent} size={18} />
              <AppText variant="small" muted style={styles.flex}>
                {t('chat.groups.support_details')}
              </AppText>
              <IconButton
                icon="close"
                label={t('app.common.dismissMessage')}
                size={30}
                onPress={() => setNoticeClosed(true)}
              />
            </View>
          )}

          <View ref={body} style={styles.fill}>
            {missing ? (
              <StateView
                title={
                  group
                    ? t('chat.errors.Er is een fout opgetreden')
                    : t('app.chat.unavailable')
                }
                action={{
                  label: t('app.common.retry'),
                  onPress: () => store.reload(groupId),
                }}
              />
            ) : conversation.status === 'loading' && rows.length === 0 ? (
              <StateView loading title={t('app.common.loading')} />
            ) : empty ? (
              <View style={styles.empty}>
                <Icon name="chat" color={theme.textMuted} size={40} />
                <AppText muted style={styles.center}>
                  {t('chat.messages.no_messages')}
                </AppText>
              </View>
            ) : (
              <MessageList
                key={groupId}
                ref={list}
                data={rows}
                keyExtractor={(row) => row.key}
                renderItem={renderRow}
                header={start}
                onStartReached={() => store.loadOlder(groupId)}
                onAwayChange={(away) => setAwaySince(away ? (messages[0]?.id ?? 0) : null)}
              />
            )}

            {awaySince !== null && (
              <Animated.View entering={ZoomIn.duration(140)} exiting={ZoomOut.duration(120)} style={styles.jump}>
                <IconButton
                  icon="down"
                  label={t('app.chat.jumpToLatest')}
                  size={44}
                  background={theme.surface}
                  onPress={() => list.current?.toLatest()}
                  style={[styles.jumpButton, { borderColor: theme.border }]}
                />
                {arrived > 0 && (
                  <View style={[styles.jumpCount, { backgroundColor: theme.primary }]}>
                    <AppText style={[styles.jumpCountText, { color: theme.onPrimary }]}>
                      {arrived > 99 ? '99+' : arrived}
                    </AppText>
                  </View>
                )}
              </Animated.View>
            )}

            {toast && (
              <Animated.View
                entering={FadeIn.duration(120)}
                exiting={FadeOut.duration(160)}
                accessibilityLiveRegion="polite"
                role="status"
                style={[styles.toast, { backgroundColor: theme.text }]}>
                <AppText variant="small" style={{ color: theme.background }}>
                  {toast}
                </AppText>
              </Animated.View>
            )}

            {dropping && group?.active !== false && (
              <View
                style={[
                  styles.drop,
                  { borderColor: theme.accent, backgroundColor: theme.glass },
                ]}>
                <Icon name="addPhoto" color={theme.accent} size={40} />
                <AppText variant="heading">{t('app.chat.dropPhotos')}</AppText>
              </View>
            )}
          </View>

          {disabled ? (
            <View
              style={[
                styles.disabled,
                {
                  backgroundColor: theme.surface,
                  borderTopColor: theme.border,
                  paddingBottom: (wide ? 0 : insets.bottom) + space.m,
                },
              ]}>
              <Icon name="ban" color={theme.textMuted} size={18} />
              <AppText variant="small" muted style={styles.flex}>
                {t('chat.groups.status.disabled')}
              </AppText>
              {group && canManage(group, me) && (
                <Button
                  small
                  label={t('chat.messages.menu.enable_group')}
                  onPress={() => setActivating(true)}
                />
              )}
            </View>
          ) : (
            <Composer
              groupId={groupId}
              editing={editing}
              onEditingChange={setEditing}
              onSent={() => setTimeout(() => list.current?.toLatest(), 50)}
            />
          )}
        </KeyboardAvoidingView>
      </View>

      {panel &&
        (beside ? (
          <View style={styles.panel}>{panel}</View>
        ) : (
          <Animated.View
            entering={SlideInRight.duration(200)}
            style={[styles.overlay, wide && [styles.drawer, { boxShadow: theme.shadow }]]}>
            {panel}
          </Animated.View>
        ))}

      {menu && (
        <MessageMenu
          message={menu.message}
          point={menu.point}
          actions={menuActions(menu.message)}
          onClose={() => setMenu(null)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={t('app.chat.deleteTitle')}
          message={t('app.chat.deleteText')}
          confirmLabel={t('app.chat.delete')}
          danger
          onConfirm={async () => {
            await store.remove(groupId, deleting.id);
            if (editing?.id === deleting.id) setEditing(null);
          }}
          onClose={() => setDeleting(null)}>
          {deleting.text !== '' && (
            <AppText
              variant="small"
              numberOfLines={3}
              style={[styles.quote, { borderLeftColor: theme.border }]}>
              {deleting.text}
            </AppText>
          )}
        </ConfirmDialog>
      )}
      {activating && (
        <ConfirmDialog
          title={t('chat.messages.menu.enable_group')}
          message={t('app.chat.enableConfirm')}
          confirmLabel={t('chat.messages.menu.enable_group')}
          onConfirm={() => store.setStatus(groupId, STATUS.active)}
          onClose={() => setActivating(false)}
        />
      )}
      {viewing !== null && (
        <PhotoViewer
          photos={viewerPictures.map((p) => ({
            key: p.dir,
            uri: chatPictureUrl(api, p.dir),
            caption: p.username,
            detail: fullTime(messages.find((m) => m.id === p.messageId)?.at ?? 0),
          }))}
          index={Math.max(
            0,
            viewerPictures.findIndex((p) => p.dir === viewing),
          )}
          onIndex={(i) => setViewing(viewerPictures[i].dir)}
          onClose={() => setViewing(null)}
          actions={(photo) => [
            {
              icon: 'external',
              label: t('app.chat.openOriginal'),
              onPress: () => Linking.openURL(photo.uri).catch(() => undefined),
            },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, flexDirection: 'row', overflow: 'hidden' },
  fill: { flex: 1, minWidth: 0 },
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.s,
    paddingBottom: space.s,
    borderBottomWidth: 1,
  },
  titleButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingLeft: space.xs,
    borderRadius: radius.m,
    overflow: 'hidden',
    minWidth: 0,
  },
  titles: { flex: 1, minWidth: 0 },
  name: { fontSize: 17, lineHeight: 22, fontWeight: '700' },
  subtitle: { fontSize: 13, lineHeight: 17 },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    paddingLeft: space.m,
    paddingRight: space.xs,
    paddingVertical: 6,
  },
  day: { alignItems: 'center', paddingVertical: space.s },
  dayChip: { borderRadius: radius.pill, paddingHorizontal: space.m, paddingVertical: 3 },
  dayText: { fontSize: 12, lineHeight: 16, fontWeight: '700' },
  unread: { flexDirection: 'row', alignItems: 'center', gap: space.s, padding: space.s },
  rule: { flex: 1, height: 1, opacity: 0.5 },
  start: { alignItems: 'center', padding: space.m, minHeight: 20 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.m },
  jump: { position: 'absolute', right: space.m, bottom: space.m },
  jumpButton: { borderWidth: 1 },
  jumpCount: {
    position: 'absolute',
    top: -6,
    alignSelf: 'center',
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    alignItems: 'center',
  },
  jumpCountText: { fontSize: 12, lineHeight: 20, fontWeight: '700' },
  toast: {
    position: 'absolute',
    bottom: space.m,
    alignSelf: 'center',
    borderRadius: radius.pill,
    paddingHorizontal: space.l,
    paddingVertical: space.s,
  },
  drop: {
    position: 'absolute',
    top: space.s,
    left: space.s,
    right: space.s,
    bottom: space.s,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.s,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderRadius: radius.l,
    pointerEvents: 'none',
  },
  disabled: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    borderTopWidth: 1,
    paddingHorizontal: space.l,
    paddingTop: space.m,
  },
  panel: { width: 320 },
  overlay: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 },
  drawer: { left: undefined, width: 340, maxWidth: '100%' },
  quote: { borderLeftWidth: 3, paddingLeft: space.s },
});
