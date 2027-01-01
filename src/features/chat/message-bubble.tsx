/** One message: bubble, pictures, links, and on a computer its hover actions. */
import { Image } from 'expo-image';
import { memo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewProps,
} from 'react-native';

import { AppText } from '@/components/app-text';
import { Icon } from '@/components/icon';
import { Tappable } from '@/components/tappable';
import type { RemoteApi } from '@/data/remote/api';
import { profilePictureUrl, rankKey } from '@/data/remote/profile';
import { usePhotoViewer } from '@/features/photos/viewer';
import { radius, space, useTheme, type Theme } from '@/theme';

import { clockTime } from './format';
import { BOT_USER_ID, splitLinks } from './model';
import { Avatar, IconButton, useNameColor } from './parts';
import type { Message, Picture } from './protocol';
import type { Pending } from './store';

export type Point = { x: number; y: number };

const AVATAR = 34;

export const chatPictureUrl = (api: RemoteApi, dir: string) =>
  `${api.service}/chat_pictures/${dir.split('/').filter(Boolean).map(encodeURIComponent).join('/')}`;

const openLink = (url: string) => Linking.openURL(url).catch(() => undefined);

function LinkedText({
  text,
  color,
  linkColor,
  selectable,
  onLongPress,
}: {
  text: string;
  color: string;
  linkColor: string;
  selectable: boolean;
  onLongPress?: () => void;
}) {
  return (
    <Text selectable={selectable} style={[styles.text, { color }]}>
      {splitLinks(text).map((part, i) =>
        part.url ? (
          <Text
            key={i}
            accessibilityRole="link"
            onPress={() => openLink(part.url!)}
            onLongPress={onLongPress}
            style={[styles.link, { color: linkColor }]}>
            {part.text}
          </Text>
        ) : (
          part.text
        ),
      )}
    </Text>
  );
}

function Pictures({
  uris,
  onOpen,
  onLongPress,
}: {
  uris: string[];
  onOpen?: (index: number) => void;
  onLongPress?: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const shown = uris.slice(0, 4);
  const more = uris.length - shown.length;
  return (
    <View style={[styles.pictures, uris.length === 1 ? styles.single : styles.grid]}>
      {shown.map((uri, i) => (
        <Pressable
          key={uri}
          accessibilityRole="button"
          accessibilityLabel={t('app.viewer.show', { number: i + 1 })}
          disabled={!onOpen}
          onPress={() => onOpen?.(i)}
          onLongPress={onLongPress}
          style={[
            // Three pictures: one across, two below.
            uris.length === 1 || (uris.length === 3 && i === 0)
              ? styles.singlePicture
              : styles.gridPicture,
            { backgroundColor: theme.surfaceMuted },
          ]}>
          <Image
            source={{ uri }}
            style={styles.image}
            contentFit="cover"
            transition={150}
            recyclingKey={uri}
          />
          {more > 0 && i === shown.length - 1 && (
            <View style={styles.more}>
              <AppText style={styles.moreText}>+{more}</AppText>
            </View>
          )}
        </Pressable>
      ))}
    </View>
  );
}

function bubbleColors(theme: Theme, own: boolean, bot: boolean) {
  if (own) {
    return {
      backgroundColor: theme.primary,
      borderColor: theme.primary,
      color: theme.onPrimary,
      linkColor: theme.onPrimary,
      metaColor: 'rgba(255,255,255,0.78)',
    };
  }
  return {
    backgroundColor: bot ? theme.surfaceMuted : theme.surface,
    borderColor: bot ? theme.location : theme.border,
    color: theme.text,
    linkColor: theme.accent,
    metaColor: theme.textMuted,
  };
}

/** Rounded, with the corners between messages of one run tightened. */
const corners = (own: boolean, first: boolean, last: boolean) =>
  own
    ? { borderTopRightRadius: first ? 18 : 6, borderBottomRightRadius: last ? 18 : 6 }
    : { borderTopLeftRadius: first ? 18 : 6, borderBottomLeftRadius: last ? 18 : 6 };

export type BubbleActions = {
  copy?: () => void;
  edit?: () => void;
  remove?: () => void;
};

export const MessageBubble = memo(function MessageBubble({
  message,
  own,
  first,
  last,
  pictures,
  api,
  fine,
  highlighted,
  onMenu,
  onPicture,
  onProfile,
  actions,
}: {
  message: Message;
  own: boolean;
  first: boolean;
  last: boolean;
  pictures: Picture[] | undefined;
  api: RemoteApi;
  /** Mouse or trackpad: hover actions and right-click instead of long press. */
  fine: boolean;
  highlighted: boolean;
  onMenu: (message: Message, point?: Point) => void;
  onPicture: (dir: string) => void;
  onProfile: (message: Message) => void;
  actions: (message: Message) => BubbleActions;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [hover, setHover] = useState(false);
  const bot = message.userId === BOT_USER_ID;
  const nameColor = useNameColor(message.username);
  const colors = bubbleColors(theme, own, bot);
  const rank = bot ? 'chat.app_ranks.bot' : rankKey(message.rank);
  const uris = pictures?.map((p) => chatPictureUrl(api, p.dir));
  const menu = () => onMenu(message);
  const time = clockTime(message.at);

  const meta = (
    <View style={styles.meta}>
      {message.editedAt !== null && (
        <AppText style={[styles.metaText, { color: colors.metaColor }]}>
          {t('app.chat.edited')} ·
        </AppText>
      )}
      <AppText style={[styles.metaText, { color: colors.metaColor }]}>{time}</AppText>
    </View>
  );

  const content = (
    <>
      {uris && uris.length > 0 && (
        <Pictures
          uris={uris}
          onOpen={(i) => onPicture(pictures![i].dir)}
          onLongPress={fine ? undefined : menu}
        />
      )}
      <View style={[styles.body, uris && styles.bodyBelow]}>
        {message.text !== '' && (
          <View style={styles.textBox}>
            <LinkedText
              text={message.text}
              color={colors.color}
              linkColor={colors.linkColor}
              selectable={fine}
              onLongPress={fine ? undefined : menu}
            />
          </View>
        )}
        {meta}
      </View>
    </>
  );

  const bubbleStyle = [
    styles.bubble,
    corners(own, first, last),
    {
      backgroundColor: colors.backgroundColor,
      borderColor: highlighted ? theme.accent : colors.borderColor,
    },
    bot && styles.botBubble,
    highlighted && styles.highlighted,
  ];

  // A link or picture under the pointer keeps its own press.
  const context: ViewProps = fine
    ? ({
        onContextMenu: (event: { preventDefault(): void; clientX: number; clientY: number }) => {
          event.preventDefault();
          onMenu(message, { x: event.clientX, y: event.clientY });
        },
      } as ViewProps)
    : {};

  const bubble = fine ? (
    <View {...context} style={bubbleStyle}>
      {content}
    </View>
  ) : (
    <Pressable
      onLongPress={menu}
      delayLongPress={300}
      accessibilityActions={[{ name: 'longpress', label: t('app.chat.messageActions') }]}
      onAccessibilityAction={menu}
      style={({ pressed }) => [bubbleStyle, styles.noSelect, pressed && styles.pressed]}>
      {content}
    </Pressable>
  );

  const quick = fine ? actions(message) : undefined;
  const tools = quick && (
    <View
      style={[styles.tools, { opacity: hover ? 1 : 0 }, own ? styles.toolsLeft : styles.toolsRight]}
      {...({ onFocus: () => setHover(true) } as ViewProps)}>
      <View style={[styles.toolbar, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        {quick.copy && (
          <IconButton
            icon="copy"
            label={t('chat.messages.contextmenu.copy_message')}
            size={30}
            onPress={quick.copy}
          />
        )}
        {quick.edit && (
          <IconButton
            icon="edit"
            label={t('chat.messages.contextmenu.edit.title')}
            size={30}
            onPress={quick.edit}
          />
        )}
        {quick.remove && (
          <IconButton
            icon="trash"
            label={t('app.chat.delete')}
            size={30}
            color={theme.danger}
            onPress={quick.remove}
          />
        )}
        <Tappable
          accessibilityRole="button"
          accessibilityLabel={t('app.chat.messageActions')}
          onPress={(event) => {
            const { pageX, pageY } = event.nativeEvent;
            onMenu(message, { x: pageX, y: pageY });
          }}
          style={styles.moreButton}>
          <Icon name="more" color={theme.text} size={16} />
        </Tappable>
      </View>
    </View>
  );

  const hoverProps = fine
    ? ({
        onMouseEnter: () => setHover(true),
        onMouseLeave: () => setHover(false),
      } as ViewProps)
    : {};

  return (
    <View
      {...hoverProps}
      style={[styles.row, own ? styles.rowOwn : styles.rowOther, last && styles.rowLast]}>
      {!own && (
        <View style={styles.avatarColumn}>
          {first && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('chat.messages.contextmenu.profile', {
                username: message.username,
              })}
              disabled={bot}
              onPress={() => onProfile(message)}>
              <Avatar
                name={message.username}
                size={AVATAR}
                bot={bot}
                uri={message.avatar ? profilePictureUrl(api, message.avatar) : undefined}
              />
            </Pressable>
          )}
        </View>
      )}
      <View style={[styles.column, own ? styles.alignEnd : styles.alignStart]}>
        {!own && first && (
          <View style={styles.author}>
            <AppText
              numberOfLines={1}
              onPress={bot ? undefined : () => onProfile(message)}
              style={[styles.name, { color: bot ? theme.text : nameColor }]}>
              {message.username}
            </AppText>
            {rank && <RankBadge label={t(rank)} strong={message.rank === 10 && !bot} />}
          </View>
        )}
        <View style={styles.line}>
          {own && tools}
          {bubble}
          {!own && tools}
        </View>
      </View>
    </View>
  );
});

export function RankBadge({ label, strong }: { label: string; strong?: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.rank, { backgroundColor: strong ? theme.location : theme.surfaceMuted }]}>
      <AppText style={[styles.rankText, { color: strong ? theme.onLocation : theme.textMuted }]}>
        {label}
      </AppText>
    </View>
  );
}

/** A message still on its way, or one that did not get through. */
export const PendingBubble = memo(function PendingBubble({
  pending,
  first,
  last,
  onRetry,
  onDiscard,
}: {
  pending: Pending;
  first: boolean;
  last: boolean;
  onRetry: (key: number) => void;
  onDiscard: (key: number) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const failed = pending.status === 'failed';
  const colors = bubbleColors(theme, true, false);
  const [show, viewer] = usePhotoViewer();
  const uris = pending.pictures.map((p) => p.uri);
  return (
    <View style={[styles.row, styles.rowOwn, last && styles.rowLast]}>
      <View style={[styles.column, styles.alignEnd]}>
        <View
          style={[
            styles.bubble,
            corners(true, first, last),
            { backgroundColor: colors.backgroundColor, borderColor: colors.borderColor },
            !failed && styles.sending,
          ]}>
          {uris.length > 0 && (
            <Pictures
              uris={uris}
              onOpen={(i) =>
                show(
                  uris.map((uri) => ({ key: uri, uri })),
                  i,
                )
              }
            />
          )}
          <View style={[styles.body, pending.pictures.length > 0 && styles.bodyBelow]}>
            {pending.text !== '' && (
              <View style={styles.textBox}>
                <LinkedText
                  text={pending.text}
                  color={colors.color}
                  linkColor={colors.linkColor}
                  selectable
                />
              </View>
            )}
            <View style={styles.meta}>
              {failed ? (
                <Icon name="alert" color={colors.color} size={13} />
              ) : (
                <Icon name="recent" color={colors.metaColor} size={13} />
              )}
            </View>
          </View>
        </View>
        {failed ? (
          <View accessibilityLiveRegion="polite" style={styles.failed}>
            <AppText variant="small" style={[styles.strong, { color: theme.danger }]}>
              {t('app.chat.notSent')}
            </AppText>
            <Tappable
              accessibilityRole="button"
              accessibilityLabel={t('app.common.retry')}
              hitSlop={8}
              onPress={() => onRetry(pending.key)}
              style={styles.failedAction}>
              <Icon name="refresh" color={theme.accent} size={15} />
              <AppText variant="small" style={[styles.strong, { color: theme.accent }]}>
                {t('app.common.retry')}
              </AppText>
            </Tappable>
            <Tappable
              accessibilityRole="button"
              accessibilityLabel={t('app.chat.discard')}
              hitSlop={8}
              onPress={() => onDiscard(pending.key)}
              style={styles.failedAction}>
              <Icon name="trash" color={theme.textMuted} size={15} />
              <AppText variant="small" muted style={styles.strong}>
                {t('app.chat.discard')}
              </AppText>
            </Tappable>
          </View>
        ) : (
          <View style={styles.progress}>
            <ActivityIndicator size="small" color={theme.textMuted} style={styles.spinner} />
            <AppText style={[styles.metaText, { color: theme.textMuted }]}>
              {t('app.chat.sending')}
            </AppText>
          </View>
        )}
      </View>
      {viewer}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', paddingHorizontal: space.m, paddingTop: 2, gap: space.s },
  rowLast: { paddingBottom: space.s },
  rowOwn: { justifyContent: 'flex-end', paddingLeft: 48 },
  rowOther: { justifyContent: 'flex-start', paddingRight: space.l },
  avatarColumn: { width: AVATAR, paddingTop: 2 },
  column: { flex: 1, minWidth: 0, gap: 3 },
  alignEnd: { alignItems: 'flex-end' },
  alignStart: { alignItems: 'flex-start' },
  author: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 4 },
  name: { flexShrink: 1, fontSize: 13, lineHeight: 18, fontWeight: '700' },
  rank: { borderRadius: 6, paddingHorizontal: 6 },
  rankText: { fontSize: 11, lineHeight: 16, fontWeight: '700' },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.xs, maxWidth: '100%' },
  bubble: {
    flexShrink: 1,
    maxWidth: 520,
    borderRadius: 18,
    borderWidth: 1,
    padding: 3,
    overflow: 'hidden',
  },
  botBubble: { borderStyle: 'dashed' },
  highlighted: { borderWidth: 1, borderStyle: 'solid' },
  noSelect: { userSelect: 'none' },
  pressed: { opacity: 0.85 },
  sending: { opacity: 0.7 },
  body: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
    columnGap: space.s,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  bodyBelow: { paddingTop: space.xs },
  textBox: { flexShrink: 1, flexGrow: 1 },
  text: { fontSize: 16, lineHeight: 22 },
  link: { textDecorationLine: 'underline' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 3, marginLeft: 'auto' },
  metaText: { fontSize: 11, lineHeight: 16 },
  pictures: { borderRadius: 15, overflow: 'hidden' },
  single: { width: 260, maxWidth: '100%' },
  grid: { width: 244, maxWidth: '100%', flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  singlePicture: { width: '100%', aspectRatio: 4 / 3 },
  gridPicture: { width: 121, maxWidth: '49.5%', aspectRatio: 1 },
  image: { width: '100%', height: '100%' },
  more: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  moreText: { color: '#ffffff', fontSize: 22, lineHeight: 28, fontWeight: '700' },
  tools: { flexShrink: 0 },
  toolsLeft: { alignSelf: 'center' },
  toolsRight: { alignSelf: 'center' },
  toolbar: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: radius.pill,
    padding: 1,
  },
  moreButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  failed: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingRight: 2 },
  failedAction: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 28 },
  strong: { fontWeight: '700' },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  spinner: { transform: [{ scale: 0.6 }] },
});
