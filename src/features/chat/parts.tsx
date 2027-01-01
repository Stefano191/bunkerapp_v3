/** Small pieces shared by the chat screens. */
import { useNetworkState } from 'expo-network';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Icon, type IconName } from '@/components/icon';
import { SheetModal } from '@/components/sheet-modal';
import { Tappable } from '@/components/tappable';
import { Thumbnail } from '@/features/profile/thumbnail';
import { tick } from '@/services/haptics';
import { DANGER_FILL, radius, space, useColorMode, useTheme } from '@/theme';

import { useChat, useChatStore } from './chat-provider';
import { initials, type GroupKind } from './model';

/** A mouse or trackpad: hover, right-click and Enter to send. */
export const finePointer = () =>
  Platform.OS === 'web' && window.matchMedia?.('(pointer: fine)').matches === true;

export const closeChat = () => router.dismissTo('/');

/** For inputs inside a box that shows focus itself; browsers would add a blue ring. */
export const NO_OUTLINE = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;

// Earthy shades with white text, each with a lighter one for names on dark.
const HUES = [
  ['#2f6b57', '#8fd0b4'],
  ['#8a4b32', '#f0b08f'],
  ['#6b5f1f', '#ddd07a'],
  ['#7c3f66', '#e9a6d0'],
  ['#5d4a8a', '#c3b0f2'],
  ['#8c3b43', '#f3a5ab'],
  ['#4f6228', '#bcd685'],
  ['#5c5650', '#d2c7bb'],
];

const hashOf = (value: string) => {
  let hash = 0;
  for (let i = 0; i < value.length; i++) hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  return hash;
};

export function useNameColor(name: string): string {
  const dark = useColorMode() === 'dark';
  return HUES[hashOf(name) % HUES.length][dark ? 1 : 0];
}

export const KIND_ICONS: Record<GroupKind, IconName> = {
  public: 'users',
  private: 'lock',
  support: 'lifebuoy',
};

export function Avatar({
  name,
  size = 44,
  kind,
  uri,
  bot,
}: {
  name: string;
  size?: number;
  kind?: GroupKind;
  /** A profile picture, over the initials. */
  uri?: string;
  bot?: boolean;
}) {
  const theme = useTheme();
  const badge = Math.round(size * 0.42);
  return (
    <View style={{ width: size, height: size }}>
      {uri ? (
        <Thumbnail uri={uri} size={size} round fallback="account" />
      ) : (
        <View
          style={[
            styles.avatar,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: bot ? theme.location : HUES[hashOf(name) % HUES.length][0],
            },
          ]}>
          {bot ? (
            <Icon name="bot" color={theme.onLocation} size={size * 0.55} />
          ) : (
            <AppText
              style={[styles.initials, { fontSize: size * 0.36, lineHeight: size * 0.5 }]}
              allowFontScaling={false}>
              {initials(name)}
            </AppText>
          )}
        </View>
      )}
      {kind && (
        <View
          style={[
            styles.kind,
            {
              width: badge,
              height: badge,
              borderRadius: badge / 2,
              backgroundColor: theme.surfaceMuted,
              borderColor: theme.background,
            },
          ]}>
          <Icon name={KIND_ICONS[kind]} color={theme.text} size={badge * 0.6} />
        </View>
      )}
    </View>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  color,
  background,
  disabled,
  size = 40,
  selected,
  style,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  color?: string;
  background?: string;
  disabled?: boolean;
  size?: number;
  selected?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      aria-pressed={selected}
      disabled={disabled}
      hitSlop={Math.max(0, (48 - size) / 2)}
      onPress={onPress}
      style={[
        styles.iconButton,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: background ?? (selected ? theme.surfaceMuted : 'transparent'),
        },
        style,
      ]}>
      <Icon name={icon} color={color ?? theme.text} size={Math.round(size * 0.5)} />
    </Tappable>
  );
}

export function UnreadBadge({ count }: { count: number }) {
  const theme = useTheme();
  return (
    <View style={[styles.badge, { backgroundColor: theme.primary }]}>
      <AppText style={[styles.badgeText, { color: theme.onPrimary }]} allowFontScaling={false}>
        {count > 99 ? '99+' : count}
      </AppText>
    </View>
  );
}

/** Says when live updates have stopped, and offers a retry once they will not resume. */
export function ConnectionBanner() {
  const { t } = useTranslation();
  const theme = useTheme();
  const store = useChatStore();
  const connection = useChat((s) => s.connection);
  const offline = useNetworkState().isConnected === false;
  // A quick connect should not flash a message.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (connection !== 'connecting') return;
    const timer = setTimeout(() => setSlow(true), 1200);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [connection]);

  const message =
    offline || connection === 'offline'
      ? t('app.chat.offline')
      : connection === 'refused'
        ? t('app.chat.failed')
        : connection === 'connecting' && slow
          ? t('app.chat.connecting')
          : null;
  if (!message) return null;
  const quiet = connection === 'connecting' && !offline;
  return (
    <Animated.View
      entering={FadeIn.duration(150)}
      exiting={FadeOut.duration(150)}
      accessibilityLiveRegion="polite"
      role="status"
      style={[
        styles.banner,
        { backgroundColor: quiet ? theme.surfaceMuted : theme.warningBackground },
      ]}>
      <AppText
        variant="small"
        style={[styles.bannerText, { color: quiet ? theme.textMuted : theme.warningText }]}>
        {message}
      </AppText>
      {!quiet && !offline && (
        <Button small label={t('app.common.retry')} onPress={store.retryConnection} />
      )}
    </Animated.View>
  );
}

// --- Escape ------------------------------------------------------------------

const escapes: { current: (() => void) | undefined }[] = [];

function onEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented) return;
  // Keeps the popup around the chat from closing as well.
  event.preventDefault();
  escapes.at(-1)?.current?.();
}

/** While `active`, Escape runs `handler` for the topmost of these, and nothing else. */
export function useEscape(active: boolean, handler?: () => void) {
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    if (!active || typeof document === 'undefined') return;
    escapes.push(latest);
    if (escapes.length === 1) document.addEventListener('keydown', onEscape, true);
    return () => {
      escapes.splice(escapes.lastIndexOf(latest), 1);
      if (escapes.length === 0) document.removeEventListener('keydown', onEscape, true);
    };
  }, [active]);
}

// --- Confirmation ------------------------------------------------------------

export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  danger,
  onConfirm,
  onClose,
  children,
}: {
  title: string;
  message?: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<unknown>;
  onClose: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // The dialog itself closes on Escape.
  useEscape(true);

  const confirm = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await onConfirm();
      tick('success');
      onClose();
    } catch {
      setBusy(false);
      setFailed(true);
    }
  };

  return (
    <SheetModal
      visible
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button label={t('default.cancel')} onPress={onClose} style={styles.flex} />
          <Button
            variant="primary"
            label={confirmLabel}
            loading={busy}
            onPress={confirm}
            style={[styles.flex, danger && styles.danger]}
          />
        </>
      }>
      {message ? <AppText>{message}</AppText> : null}
      {children}
      {failed && (
        <AppText accessibilityRole="alert" style={{ color: theme.danger }}>
          {t('chat.errors.Er is een fout opgetreden')}
        </AppText>
      )}
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  initials: { color: '#ffffff', fontWeight: '700' },
  kind: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButton: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 12, lineHeight: 16, fontWeight: '700' },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    marginHorizontal: space.m,
    marginVertical: space.xs,
    paddingHorizontal: space.m,
    paddingVertical: space.s,
    borderRadius: radius.m,
  },
  bannerText: { flex: 1 },
  flex: { flex: 1 },
  danger: { backgroundColor: DANGER_FILL, borderColor: DANGER_FILL },
});
