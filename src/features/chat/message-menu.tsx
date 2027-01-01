/**
 * What can be done with a message: a menu at the pointer for a mouse, otherwise a
 * sheet from the bottom.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { AppText } from '@/components/app-text';
import { Icon, type IconName } from '@/components/icon';
import { SheetModal } from '@/components/sheet-modal';
import { Tappable } from '@/components/tappable';
import { radius, space, useTheme } from '@/theme';

import { fullTime } from './format';
import type { Point } from './message-bubble';
import { useEscape } from './parts';
import type { Message } from './protocol';

export type MenuAction = {
  key: string;
  label: string;
  icon: IconName;
  danger?: boolean;
  onPress: () => void;
};

const WIDTH = 260;

export function MessageMenu({
  message,
  point,
  actions,
  onClose,
}: {
  message: Message;
  point?: Point;
  actions: MenuAction[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const window = useWindowDimensions();
  const [height, setHeight] = useState(0);
  useEscape(true);

  const rows = actions.map((action) => (
    <Tappable
      key={action.key}
      accessibilityRole="menuitem"
      accessibilityLabel={action.label}
      pressScale={0.99}
      onPress={() => {
        onClose();
        action.onPress();
      }}
      style={[styles.action, point && styles.compact]}>
      <Icon name={action.icon} color={action.danger ? theme.danger : theme.textMuted} size={18} />
      <AppText
        numberOfLines={2}
        style={[styles.label, action.danger && { color: theme.danger }]}>
        {action.label}
      </AppText>
    </Tappable>
  ));

  const summary = (
    <View style={[styles.summary, { borderBottomColor: theme.border }]}>
      <AppText variant="small" muted>
        {message.username} · {fullTime(message.at)}
      </AppText>
      {message.editedAt !== null && (
        <AppText variant="small" muted>
          {t('chat.messages.edited', { timestamp: fullTime(message.editedAt) })}
        </AppText>
      )}
      {message.text !== '' && (
        <AppText variant="small" numberOfLines={point ? 2 : 4}>
          {message.text}
        </AppText>
      )}
    </View>
  );

  if (!point) {
    return (
      <SheetModal visible title={t('app.chat.messageActions')} onClose={onClose}>
        {summary}
        <View role="menu">{rows}</View>
      </SheetModal>
    );
  }

  const left = Math.max(space.s, Math.min(point.x, window.width - WIDTH - space.s));
  const top = Math.max(space.s, Math.min(point.y, window.height - height - space.s));
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('app.common.dismiss')}
        tabIndex={-1}
        onPress={onClose}
        {...({
          onContextMenu: (event: { preventDefault(): void }) => {
            event.preventDefault();
            onClose();
          },
        } as object)}
        style={styles.backdrop}
      />
      <Animated.View
        entering={FadeIn.duration(90)}
        role="menu"
        onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
        style={[
          styles.menu,
          {
            left,
            top,
            backgroundColor: theme.surface,
            borderColor: theme.border,
            boxShadow: theme.shadow,
          },
        ]}>
        {summary}
        {rows}
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, cursor: 'auto' },
  menu: {
    position: 'absolute',
    width: WIDTH,
    borderRadius: radius.m,
    borderWidth: 1,
    padding: 6,
  },
  summary: {
    gap: 2,
    paddingHorizontal: space.s,
    paddingTop: 2,
    paddingBottom: space.s,
    marginBottom: 4,
    borderBottomWidth: 1,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    minHeight: 48,
    paddingHorizontal: space.s,
    borderRadius: radius.s,
    overflow: 'hidden',
  },
  compact: { minHeight: 38 },
  label: { flex: 1, fontSize: 15, fontWeight: '600' },
});
