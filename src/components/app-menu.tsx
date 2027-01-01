/**
 * The menu: a side rail on wide screens, a bar under the map on phones. It can show only
 * its icons, or be put away altogether. On a computer the icons name themselves on hover.
 */
import { router, usePathname, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Platform,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useUnreadCount } from '@/features/chat/chat-provider';
import { leaveThen } from '@/state/leave-guard';
import { useSettings, type Settings } from '@/state/settings';
import { radius, space, useTheme, WIDE_BREAKPOINT } from '@/theme';

import { AppText } from './app-text';
import { Icon, type IconName } from './icon';
import { CHAT_ENTRY, RAIL_ENTRIES, type MenuEntry } from './menu-entries';
import { Tappable } from './tappable';

const ICON_RAIL = 56;
const OPEN_RAIL = 248;
const FLYOUT_MOTION = {
  transitionProperty: 'width, box-shadow',
  transitionDuration: '180ms',
  transitionTimingFunction: 'ease-out',
} as unknown as ViewStyle;

const MAIN: MenuEntry[] = [
  { href: '/', label: 'app.tabs.explore', icon: 'explore' },
  { href: '/library', label: 'app.tabs.library', icon: 'library' },
  { href: '/saved', label: 'app.tabs.saved', icon: 'favourite' },
  CHAT_ENTRY,
  { href: '/account', label: 'app.tabs.menu', icon: 'menu' },
];

/** Opens a page over the map, in place of the one that may be open. */
function open(href: Href, onMap: boolean) {
  const go = () => {
    if (!onMap) router.dismissTo('/');
    if (href !== '/') router.push(href);
  };
  if (onMap) go();
  else leaveThen(go);
}

function useMenu() {
  const { settings, update } = useSettings();
  const pathname = usePathname();
  const wide = useWindowDimensions().width >= WIDE_BREAKPOINT;
  const mode = settings.menuMode;
  return {
    wide,
    pathname,
    labels: mode === 'full' || (mode === 'auto' && !(wide && Platform.OS === 'web')),
    hidden: mode === 'hidden',
    set: (menuMode: Settings['menuMode']) => update({ menuMode }),
  };
}

/** Opens while the mouse or the keyboard is on it, with a pause so passing by does not. */
function useHoverOpen() {
  const [shown, setShown] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const later = (next: boolean) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setShown(next), next ? 90 : 220);
  };
  const props = {
    onPointerEnter: (event: { nativeEvent: { pointerType?: string } }) => {
      if (event.nativeEvent.pointerType !== 'touch') later(true);
    },
    onPointerLeave: () => later(false),
    // Only for the keyboard: a focus given back by a closing page must not open it.
    onFocus: (event: { target: unknown }) => {
      if ((event.target as Element).matches?.(':focus-visible')) later(true);
    },
    onBlur: () => later(false),
  } as unknown as ViewProps;
  const close = () => {
    clearTimeout(timer.current);
    setShown(false);
  };
  return { shown, close, props };
}

/** For wide screens, where it stays beside the pages that are open. */
export function SideMenu() {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { wide, pathname, labels, hidden, set } = useMenu();
  const hover = useHoverOpen();
  // Over the map, so it does not move when the menu opens.
  const flyout = Platform.OS === 'web' && !labels;

  // The drive view takes the whole screen.
  if (!wide || pathname === '/navigate') return null;
  if (hidden) {
    // A narrow tab on the left edge, within the gap beside the floating panels.
    return (
      <View style={styles.revealSide}>
        <Tappable
          accessibilityRole="button"
          accessibilityLabel={t('app.menu.show')}
          hitSlop={{ right: 12 }}
          onDark
          onPress={() => set('auto')}
          style={[styles.handleSide, { backgroundColor: theme.chrome }]}>
          <Icon name="chevron" color={theme.onChrome} size={16} />
        </Tappable>
      </View>
    );
  }

  const button = (entry: MenuEntry) => (
    <MenuButton
      key={entry.label}
      entry={entry}
      wide
      row={flyout}
      labels={labels}
      selected={
        entry.href === '/' ? pathname === '/' : pathname.startsWith(String(entry.href))
      }
      onPress={() => {
        hover.close();
        open(entry.href, pathname === '/');
      }}
    />
  );
  const entries = (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={flyout ? styles.flyoutItems : styles.railItems}>
      {MAIN.map(button)}
      <View
        style={[
          styles.divider,
          flyout && styles.flyoutDivider,
          { backgroundColor: theme.onChromeMuted },
        ]}
      />
      {RAIL_ENTRIES.map(button)}
    </ScrollView>
  );
  const frame = {
    backgroundColor: theme.chrome,
    borderColor: theme.border,
    paddingTop: insets.top + space.s,
    paddingBottom: insets.bottom + space.s,
  };

  if (flyout) {
    return (
      <View style={styles.slot}>
        <View
          role="navigation"
          {...hover.props}
          style={[
            styles.rail,
            styles.flyout,
            FLYOUT_MOTION,
            frame,
            hover.shown && { width: OPEN_RAIL, boxShadow: theme.shadow },
          ]}>
          {entries}
          <View style={styles.flyoutControls}>
            <RowControl
              icon="railFull"
              label={t('app.menu.showLabels')}
              onPress={() => {
                hover.close();
                set('full');
              }}
            />
            <RowControl icon="previous" label={t('app.menu.hide')} onPress={() => set('hidden')} />
          </View>
        </View>
      </View>
    );
  }
  return (
    <View role="navigation" style={[styles.rail, labels ? styles.railWide : styles.railNarrow, frame]}>
      {entries}
      <View style={[styles.railControls, labels && styles.railControlsRow]}>
        <Control
          icon={labels ? 'railSmall' : 'railFull'}
          label={t(labels ? 'app.menu.iconsOnly' : 'app.menu.showLabels')}
          onPress={() => set(labels ? 'icons' : 'full')}
        />
        <Control icon="previous" label={t('app.menu.hide')} onPress={() => set('hidden')} />
      </View>
    </View>
  );
}

/** For phones, under the map; open pages cover it. */
export function BottomMenu() {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { wide, pathname, labels, hidden, set } = useMenu();

  if (wide) return null;
  if (hidden) {
    // The map still ends above the phone's own gesture area.
    return (
      <View style={{ paddingBottom: insets.bottom }}>
        <View style={[styles.revealBottom, { bottom: insets.bottom }]}>
          <Tappable
            accessibilityRole="button"
            accessibilityLabel={t('app.menu.show')}
            hitSlop={{ top: 14 }}
            onDark
            onPress={() => set('full')}
            style={[styles.handleBottom, { backgroundColor: theme.chrome }]}>
            <Icon name="collapse" color={theme.onChrome} size={16} />
          </Tappable>
        </View>
      </View>
    );
  }
  return (
    <View
      role="navigation"
      style={[
        styles.bar,
        {
          backgroundColor: theme.chrome,
          borderColor: theme.border,
          paddingBottom: insets.bottom,
        },
      ]}>
      {MAIN.map((entry) => (
        <MenuButton
          key={entry.label}
          entry={entry}
          wide={false}
          labels={labels}
          selected={entry.href === pathname}
          onPress={() => open(entry.href, pathname === '/')}
        />
      ))}
      <View style={styles.barControls}>
        <Control
          compact
          icon={labels ? 'railSmall' : 'railFull'}
          label={t(labels ? 'app.menu.iconsOnly' : 'app.menu.showLabels')}
          onPress={() => set(labels ? 'icons' : 'full')}
        />
        <Control compact icon="expand" label={t('app.menu.hide')} onPress={() => set('hidden')} />
      </View>
    </View>
  );
}

function MenuButton({
  entry,
  wide,
  row,
  labels,
  selected,
  onPress,
}: {
  entry: MenuEntry;
  wide: boolean;
  /** The name beside the icon, as in the menu that opens on hover. */
  row?: boolean;
  labels: boolean;
  selected: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const color = selected ? theme.onChrome : theme.onChromeMuted;
  const label = t(entry.label);
  const unread = useUnreadCount();
  const badge = entry === CHAT_ENTRY && unread > 0 ? unread : 0;
  return (
    <Tappable
      accessibilityRole="tab"
      accessibilityLabel={badge ? `${label}, ${t('app.chat.unreadCount', { count: badge })}` : label}
      accessibilityState={{ selected }}
      aria-current={selected ? 'page' : undefined}
      onDark
      onPress={onPress}
      style={
        row
          ? styles.rowTab
          : wide
            ? [styles.railTab, !labels && styles.railTabSmall]
            : [styles.barTab, !labels && styles.barTabSmall]
      }>
      <View style={row && styles.rowIcon}>
        <View>
          {/* Always coloured: Android loses the round corners of a background added later. */}
          <View
            style={[styles.iconWell, { backgroundColor: selected ? theme.primary : 'transparent' }]}>
            <Icon name={entry.icon} color={selected ? theme.onPrimary : color} size={22} />
          </View>
          {badge > 0 && (
            <View style={[styles.badge, { backgroundColor: theme.location }]}>
              <AppText
                style={[styles.badgeText, { color: theme.onLocation }]}
                allowFontScaling={false}>
                {badge > 99 ? '99+' : badge}
              </AppText>
            </View>
          )}
        </View>
      </View>
      {row ? (
        <AppText numberOfLines={1} style={[styles.rowLabel, { color }]}>
          {label}
        </AppText>
      ) : (
        labels && (
          // The bar has five tabs, so its words stay on one line rather than break.
          <AppText
            variant="small"
            numberOfLines={wide ? 3 : 1}
            adjustsFontSizeToFit={!wide}
            style={[styles.label, !wide && styles.barLabel, { color }]}>
            {label}
          </AppText>
        )
      )}
    </Tappable>
  );
}

/** A button under the menu that opens on hover, named like its entries. */
function RowControl({
  icon,
  label,
  onPress,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={label}
      onDark
      onPress={onPress}
      style={[styles.rowTab, styles.rowControl]}>
      <View style={styles.rowIcon}>
        <Icon name={icon} color={theme.onChromeMuted} size={18} />
      </View>
      <AppText numberOfLines={1} style={[styles.rowLabel, { color: theme.onChromeMuted }]}>
        {label}
      </AppText>
    </Tappable>
  );
}

function Control({
  icon,
  label,
  onPress,
  compact,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** Half height, to stack the two in the phone's bar. */
  compact?: boolean;
}) {
  const theme = useTheme();
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={label}
      onDark
      hitSlop={compact ? { left: 6, right: 4 } : 0}
      onPress={onPress}
      style={[styles.control, compact && styles.controlCompact]}>
      <Icon name={icon} color={theme.onChromeMuted} size={compact ? 16 : 18} />
    </Tappable>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'stretch', borderTopWidth: 1 },
  rail: { alignItems: 'center', gap: space.s, borderRightWidth: 1 },
  railWide: { width: 88 },
  railNarrow: { width: 56 },
  railItems: { alignItems: 'center', gap: 2 },
  divider: { width: 32, height: 1, opacity: 0.35, marginVertical: space.xs },
  barTab: { flex: 1, minHeight: 62, alignItems: 'center', justifyContent: 'center', gap: 2 },
  barTabSmall: { minHeight: 48 },
  railTab: { width: 84, minHeight: 54, alignItems: 'center', justifyContent: 'center', gap: 2 },
  railTabSmall: { width: 52, minHeight: 46 },
  iconWell: {
    width: 46,
    height: 30,
    // Exactly half the height: Android squared off the very large "pill" radius here.
    borderRadius: 15,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: '600',
    textAlign: 'center',
    paddingHorizontal: 2,
  },
  barLabel: { fontSize: 10.5, lineHeight: 14, paddingHorizontal: 0, alignSelf: 'stretch' },
  badge: {
    position: 'absolute',
    top: -4,
    right: 0,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 11, lineHeight: 14, fontWeight: '800' },
  barControls: { justifyContent: 'center' },
  railControls: { gap: space.xs },
  // Side by side under the wide rail, which leaves more room for the entries.
  railControlsRow: { flexDirection: 'row' },
  // Holds the icon rail's place while the rail itself grows over the map.
  slot: { width: ICON_RAIL, zIndex: 30 },
  flyout: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: ICON_RAIL,
    alignItems: 'flex-start',
    overflow: 'hidden',
  },
  flyoutItems: { alignItems: 'flex-start', gap: 2 },
  flyoutDivider: { alignSelf: 'stretch', width: 'auto', marginHorizontal: 14 },
  flyoutControls: { gap: 2 },
  rowTab: { flexDirection: 'row', alignItems: 'center', width: OPEN_RAIL, minHeight: 44 },
  rowIcon: { width: ICON_RAIL - 1, alignItems: 'center' },
  rowLabel: { width: OPEN_RAIL - ICON_RAIL - space.s, fontSize: 14, fontWeight: '600' },
  rowControl: { minHeight: 40 },
  control: {
    width: 40,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.m,
    overflow: 'hidden',
  },
  controlCompact: { width: 30, minHeight: 24 },
  revealSide: { position: 'absolute', zIndex: 20, left: 0, top: '46%' },
  handleSide: {
    width: 16,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    borderTopRightRadius: radius.m,
    borderBottomRightRadius: radius.m,
    overflow: 'hidden',
  },
  revealBottom: {
    position: 'absolute',
    zIndex: 20,
    left: 0,
    right: 0,
    alignItems: 'center',
    pointerEvents: 'box-none',
  },
  handleBottom: {
    width: 64,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderTopLeftRadius: radius.m,
    borderTopRightRadius: radius.m,
    overflow: 'hidden',
  },
});
