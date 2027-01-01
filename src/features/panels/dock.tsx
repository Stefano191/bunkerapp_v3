import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { WithFlag } from '@/components/flag';
import { Icon } from '@/components/icon';
import { Surface } from '@/components/surface';
import { radius, space, useTheme } from '@/theme';

import { placePanels, type PanelId, type Side } from './panel-layout';
import type { PanelLayoutControls } from './use-panel-layout';

export type PanelSpec = {
  id: PanelId;
  width: number;
  title: string;
  subtitle?: string;
  /** Collapsed for now, whatever the stored arrangement says; expanding calls `onExpand`. */
  tuckedAway?: boolean;
  onExpand?: () => void;
  /** Stays visible when the panel is collapsed. */
  pinned?: ReactNode;
  body: ReactNode;
  /** Pinned below the body. */
  footer?: ReactNode;
  onClose?: () => void;
};

type Props = {
  panels: PanelSpec[];
  controls: PanelLayoutControls;
  screen: { width: number; height: number };
  /** How tall each panel turned out, so that floating cards can stay clear of it. */
  onResize: (id: PanelId, height: number) => void;
};

const GAP = space.l;
/** The top of a panel (title, search and count); assumed until it has been measured. */
export const PANEL_HEADER = 190;
const SPRING = { damping: 24, stiffness: 240 };
const GRAB = Platform.OS === 'web' ? ({ cursor: 'grab' } as unknown as ViewStyle) : null;

/** Panel positions, and the room each side takes so that map tools can stay clear. */
export function dockLayout(panels: PanelSpec[], controls: PanelLayoutControls, width: number) {
  const widths = Object.fromEntries(panels.map((p) => [p.id, p.width]));
  return placePanels(controls.layout, widths, width, GAP);
}

/**
 * Floating panels docked left or right. Drag a title bar (or use its button) to
 * rearrange them; they are only as tall as their content needs.
 */
export function Dock({ panels, controls, screen, onResize }: Props) {
  const { layout, move, setCollapsed } = controls;
  const { placements } = dockLayout(panels, controls, screen.width);

  /** Docks on the half of the screen the panel was dropped on, in dropped order. */
  function drop(id: PanelId, center: number) {
    const side: Side = center < screen.width / 2 ? 'left' : 'right';
    const fromEdge = (x: number) => (side === 'left' ? x : screen.width - x);
    const before = placements.find(
      (p) =>
        p.id !== id &&
        layout.side[p.id] === side &&
        fromEdge(center) < fromEdge(p.left + p.width / 2),
    );
    move(id, side, before?.id);
  }

  return panels.map((panel) => (
    <DockPanel
      key={panel.id}
      panel={panel}
      left={placements.find((p) => p.id === panel.id)?.left ?? GAP}
      maxHeight={screen.height - GAP * 2}
      side={layout.side[panel.id]}
      collapsed={panel.tuckedAway || layout.collapsed[panel.id]}
      onCollapse={(collapsed) => {
        if (!collapsed) panel.onExpand?.();
        setCollapsed(panel.id, collapsed);
      }}
      onSwitchSide={() => move(panel.id, layout.side[panel.id] === 'left' ? 'right' : 'left')}
      onDrop={(center) => drop(panel.id, center)}
      onResize={(height) => onResize(panel.id, height)}
    />
  ));
}

function DockPanel({
  panel,
  left,
  maxHeight,
  side,
  collapsed,
  onCollapse,
  onSwitchSide,
  onDrop,
  onResize,
}: {
  panel: PanelSpec;
  left: number;
  maxHeight: number;
  side: Side;
  collapsed: boolean;
  onCollapse: (collapsed: boolean) => void;
  onSwitchSide: () => void;
  onDrop: (center: number) => void;
  onResize: (height: number) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const x = useSharedValue(left);
  const drag = useSharedValue(0);
  const lifted = useSharedValue(0);
  useEffect(() => {
    x.set(withSpring(left, SPRING));
  }, [left, x]);

  const pan = Gesture.Pan()
    .runOnJS(true)
    // Leaves clicks on the title bar buttons alone.
    .activeOffsetX([-8, 8])
    .onStart(() => {
      lifted.set(withTiming(1, { duration: 120 }));
    })
    .onUpdate((event) => {
      drag.set(event.translationX);
    })
    .onEnd((event) => {
      // Springs on from where it was let go, to wherever it now belongs.
      x.set(left + event.translationX);
      drag.set(0);
      x.set(withSpring(left, SPRING));
      onDrop(left + event.translationX + panel.width / 2);
    })
    .onFinalize(() => {
      drag.set(withTiming(0));
      lifted.set(withTiming(0));
    });

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value + drag.value }],
    zIndex: lifted.value > 0 ? 2 : 1,
  }));

  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      exiting={FadeOut.duration(140)}
      onLayout={({ nativeEvent: { layout } }) => onResize(Math.round(layout.height))}
      style={[styles.panel, { width: panel.width, maxHeight }, style]}>
      <Surface style={styles.surface}>
        <GestureDetector gesture={pan}>
          <View style={[styles.bar, { backgroundColor: theme.chrome }, GRAB]}>
            <Icon name="grip" color={theme.onChromeMuted} size={18} />
            <View style={styles.titles}>
              <AppText style={[styles.title, { color: theme.onChrome }]} numberOfLines={2}>
                {panel.title}
              </AppText>
              {panel.subtitle ? (
                <WithFlag place={panel.subtitle} size={14}>
                  <AppText variant="small" style={{ color: theme.onChromeMuted }} numberOfLines={1}>
                    {panel.subtitle}
                  </AppText>
                </WithFlag>
              ) : null}
            </View>
            <Button
              label={t(side === 'left' ? 'app.panel.moveRight' : 'app.panel.moveLeft')}
              icon={side === 'left' ? 'dockRight' : 'dockLeft'}
              iconOnly
              pill
              small
              variant="ghost"
              onPress={onSwitchSide}
            />
            <Button
              label={t(collapsed ? 'app.panel.expand' : 'app.panel.collapse')}
              icon={collapsed ? 'expand' : 'collapse'}
              iconOnly
              pill
              small
              variant="ghost"
              onPress={() => onCollapse(!collapsed)}
            />
            {panel.onClose && (
              <Button
                label={t('app.common.close')}
                icon="close"
                iconOnly
                pill
                small
                variant="ghost"
                onPress={panel.onClose}
              />
            )}
          </View>
        </GestureDetector>
        {panel.pinned}
        {!collapsed && <View style={styles.body}>{panel.body}</View>}
        {!collapsed && panel.footer && (
          <View style={[styles.footer, { borderTopColor: theme.border }]}>{panel.footer}</View>
        )}
      </Surface>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  panel: { position: 'absolute', top: GAP, left: 0 },
  surface: { flexShrink: 1, overflow: 'hidden', borderRadius: radius.l },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingLeft: space.m,
    paddingRight: space.xs,
    paddingVertical: space.s,
    userSelect: 'none',
  },
  titles: { flex: 1, paddingLeft: space.xs },
  title: { fontSize: 17, fontWeight: '800' },
  body: { flexShrink: 1 },
  footer: {
    flexDirection: 'row',
    gap: space.s,
    padding: space.m,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
