import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Switch, useWindowDimensions, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Icon, type IconName } from '@/components/icon';
import { Segments } from '@/components/segments';
import { Surface } from '@/components/surface';
import { Tappable } from '@/components/tappable';
import { aerialYears, hasInfrared, type AerialId } from '@/features/map/aerial';
import { reliefView, useReliefView, useTilted } from '@/features/map/relief';
import { SizeControls } from '@/features/map/size-controls';
import { useSettings, type Settings } from '@/state/settings';
import { radius, space, useTheme } from '@/theme';

/** How long each year is shown while playing through them. */
const YEAR_MS = 2200;
export const CARD_WIDTH = 360;
const PADDING = 12;
const HEADER_HEIGHT = 44;
const FOOTER_HEIGHT = 38 + PADDING * 2;

const modeOf = (settings: Settings): Mode => {
  if (settings.aerial !== 'standard') return settings.infrared ? 'infrared' : 'photo';
  if (settings.mapStyle.startsWith('satellite')) return 'satellite';
  return settings.mapStyle === 'day-navigation' ? 'day' : 'night';
};

type Mode = 'satellite' | 'day' | 'night' | 'photo' | 'infrared';
/** `badge` marks a variant: the aerial photos are the satellite view, year by year. */
const MODES: { value: Mode; label: string; icon: IconName; badge?: IconName }[] = [
  { value: 'satellite', label: 'map_styles_popup.items.satellite', icon: 'satellite' },
  { value: 'photo', label: 'app.imagery.photo', icon: 'satellite', badge: 'history' },
  { value: 'day', label: 'app.imagery.day', icon: 'sun' },
  { value: 'night', label: 'app.imagery.night', icon: 'moon' },
  { value: 'infrared', label: 'app.imagery.infrared', icon: 'infrared' },
];
const isAerial = (mode: Mode) => mode === 'photo' || mode === 'infrared';

/**
 * The map layers: which map or aerial photo is the background, which year, shaded
 * LiDAR heights on top, and how large the places are drawn.
 */
export function ImageryBar({
  handle,
  maxHeight,
  onCollapse,
  onExpand,
}: {
  /** Makes the title bar drag the card around. */
  handle: (content: React.ReactNode) => React.ReactNode;
  maxHeight: number;
  onCollapse: () => void;
  /** Aerial photos or relief were just chosen, or chosen again; or left again. */
  onExpand?: (expanded: boolean) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { settings, update } = useSettings();
  const { width: screen } = useWindowDimensions();
  const [playing, setPlaying] = useState(false);
  const [sizes, setSizes] = useState(false);
  const mode = modeOf(settings);
  const relief = settings.relief !== 'off';
  const tilted = useTilted();
  const width = Math.min(CARD_WIDTH, screen - space.m * 2);

  useEffect(() => {
    if (!playing || settings.aerial === 'standard') return;
    const timer = setTimeout(() => {
      const years: AerialId[] = aerialYears(settings.infrared).filter((id) => id !== 'latest');
      const next = years[(years.indexOf(settings.aerial as AerialId) + 1) % years.length];
      update({ aerial: next });
    }, YEAR_MS);
    return () => clearTimeout(timer);
  }, [playing, settings.aerial, settings.infrared, update]);

  function choose(next: Mode) {
    setPlaying(false);
    onExpand?.(isAerial(next) || relief);
    if (next === 'day' || next === 'night') {
      return update({ aerial: 'standard', mapStyle: `${next}-navigation` });
    }
    if (next === 'satellite') {
      // Keeps the satellite variant chosen in the settings.
      const mapStyle = settings.mapStyle.startsWith('satellite')
        ? settings.mapStyle
        : 'satellite-google';
      return update({ aerial: 'standard', mapStyle });
    }
    const year = settings.aerial === 'standard' ? 'latest' : settings.aerial;
    const infrared = next === 'infrared';
    update({ infrared, aerial: infrared && !hasInfrared(year) ? '2022' : year });
  }

  function toggleRelief(on: boolean) {
    onExpand?.(on || isAerial(mode));
    if (!on) reliefView.reset();
    update({ relief: on ? 'ground' : 'off' });
  }

  return (
    <Surface style={[styles.card, { width }]}>
      {handle(
        <View style={[styles.header, { backgroundColor: theme.chrome }]}>
          <Icon name="grip" color={theme.onChromeMuted} size={18} />
          <AppText numberOfLines={1} style={[styles.title, { color: theme.onChrome }]}>
            {t('app.map.layers')}
          </AppText>
          <Tappable
            accessibilityRole="button"
            accessibilityLabel={t('app.imagery.close')}
            onDark
            hitSlop={6}
            onPress={onCollapse}
            style={styles.close}>
            <Icon name="close" color={theme.onChrome} />
          </Tappable>
        </View>,
      )}

      <ScrollView
        style={{ maxHeight: maxHeight - HEADER_HEIGHT - FOOTER_HEIGHT }}
        contentContainerStyle={styles.body}>
        <View style={styles.modes}>
          {MODES.map(({ value, label, icon, badge }) => {
            const on = mode === value;
            const color = on ? theme.onPrimary : theme.text;
            const background = on ? theme.primary : theme.surfaceMuted;
            return (
              <Tappable
                key={value}
                accessibilityRole="button"
                accessibilityLabel={t(label)}
                accessibilityState={{ selected: on }}
                aria-pressed={on}
                onDark={on}
                onPress={() => choose(value)}
                style={[styles.mode, { backgroundColor: background }]}>
                <View>
                  <Icon name={icon} color={color} />
                  {badge && (
                    <View style={[styles.modeBadge, { backgroundColor: background }]}>
                      <Icon name={badge} color={color} size={11} />
                    </View>
                  )}
                </View>
                <AppText numberOfLines={2} style={[styles.modeLabel, { color }]}>
                  {t(label)}
                </AppText>
              </Tappable>
            );
          })}
        </View>

        {isAerial(mode) && (
          <View style={styles.section}>
            <View style={styles.sectionHead}>
              <View style={styles.flex}>
                <Label>{t('app.imagery.year')}</Label>
              </View>
              <Action
                small
                icon={playing ? 'pause' : 'play'}
                label={t(playing ? 'app.imagery.pause' : 'app.imagery.play')}
                selected={playing}
                onPress={() => setPlaying(!playing)}
              />
            </View>
            <Years
              infrared={settings.infrared}
              selected={settings.aerial as AerialId}
              onSelect={(aerial) => {
                setPlaying(false);
                update({ aerial });
              }}
            />
          </View>
        )}

        <View style={[styles.section, styles.lidar, { borderTopColor: theme.border }]}>
          <View style={styles.sectionHead}>
            <Icon name="relief" color={relief ? theme.accent : theme.text} />
            <View style={styles.flex}>
              <AppText style={styles.strong}>{t('app.imagery.lidar')}</AppText>
              <AppText variant="small" muted>
                {t('app.imagery.lidarHint')}
              </AppText>
            </View>
            <Switch
              accessibilityLabel={t('app.imagery.lidar')}
              value={relief}
              onValueChange={toggleRelief}
              trackColor={{ true: theme.primary, false: theme.border }}
              thumbColor="#ffffff"
            />
          </View>
          {relief && <ReliefControls />}
        </View>

        <View style={[styles.section, styles.lidar, { borderTopColor: theme.border }]}>
          <Tappable
            accessibilityRole="button"
            accessibilityLabel={t('app.sizes.title')}
            accessibilityState={{ expanded: sizes }}
            onPress={() => setSizes(!sizes)}
            style={styles.sectionHead}>
            <Icon name="filter" color={theme.text} />
            <View style={styles.flex}>
              <AppText style={styles.strong}>{t('app.sizes.title')}</AppText>
            </View>
            <Icon name={sizes ? 'collapse' : 'expand'} color={theme.textMuted} />
          </Tappable>
          {sizes && <SizeControls heading={false} />}
        </View>
      </ScrollView>

      {/* Outside the scrolling part: always in reach, whatever the map shows. */}
      <View style={[styles.footer, { borderTopColor: theme.border }]}>
        <View style={styles.half}>
          <Action
            icon="relief"
            label={t('app.imagery.tilt')}
            selected={tilted}
            onPress={() => reliefView.update({ tilted: !tilted })}
          />
        </View>
        <View style={styles.half}>
          <Action
            icon={settings.hidePlaces ? 'hidden' : 'shown'}
            label={t('app.imagery.hidePlaces')}
            selected={settings.hidePlaces}
            onPress={() => update({ hidePlaces: !settings.hidePlaces })}
          />
        </View>
      </View>
    </Surface>
  );
}

/** All years on one line, which swipes, with arrows to the year before or after. */
function Years({
  infrared,
  selected,
  onSelect,
}: {
  infrared: boolean;
  selected: AerialId;
  onSelect: (id: AerialId) => void;
}) {
  const { t } = useTranslation();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const chips = useRef(new Map<AerialId, { x: number; width: number }>());
  const visible = useRef(0);
  // Keeps the chosen year in the middle of the line.
  const show = (animated: boolean) => {
    const chip = chips.current.get(selected);
    if (!chip || !visible.current) return;
    const x = Math.max(0, chip.x - (visible.current - chip.width) / 2);
    scroll.current?.scrollTo({ x, animated });
  };
  useEffect(() => {
    show(true);
    // Only a new choice moves the line; the helper itself changes every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  const name = (id: AerialId) => (id === 'latest' ? t('app.imagery.latest') : id);
  const usable: AerialId[] = aerialYears(infrared);
  const at = usable.indexOf(selected);
  const step = (icon: IconName, id: AerialId | undefined) => (
    <Button
      label={id ? `${t('app.imagery.year')} ${name(id)}` : t('app.imagery.year')}
      icon={icon}
      iconOnly
      pill
      small
      disabled={!id}
      onPress={() => id && onSelect(id)}
    />
  );

  return (
    <View style={styles.yearLine}>
      {step('previous', usable[at - 1])}
      <ScrollView
        ref={scroll}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.flex}
        contentContainerStyle={styles.yearRow}
        onLayout={(event) => {
          visible.current = event.nativeEvent.layout.width;
          show(false);
        }}>
        {aerialYears(false).map((id) => (
          <View
            key={id}
            style={styles.year}
            onLayout={(event) => {
              const { x, width } = event.nativeEvent.layout;
              chips.current.set(id, { x, width });
              if (id === selected) show(false);
            }}>
            <Action
              label={name(id)}
              selected={selected === id}
              disabled={infrared && !hasInfrared(id)}
              onPress={() => onSelect(id)}
            />
          </View>
        ))}
      </ScrollView>
      {step('chevron', usable[at + 1])}
    </View>
  );
}

function ReliefControls() {
  const { t } = useTranslation();
  const { settings, update } = useSettings();
  const { playing } = useReliefView();

  return (
    <>
      <View style={styles.choice}>
        <View style={styles.choiceLabel}>
          <Label>{t('app.imagery.model')}</Label>
        </View>
        <View style={styles.flex}>
          <Segments
            options={(['ground', 'surface'] as const).map((value) => ({
              value,
              label: t(`app.imagery.${value}`),
            }))}
            selected={settings.relief}
            onSelect={(value) => update({ relief: value })}
          />
        </View>
      </View>
      <View style={styles.choice}>
        <View style={styles.choiceLabel}>
          <Label>{t('app.imagery.shading')}</Label>
        </View>
        <View style={styles.flex}>
          <Segments
            options={(['soft', 'normal', 'strong'] as const).map((value) => ({
              value,
              label: t(`app.imagery.${value}`),
            }))}
            selected={settings.reliefStrength}
            onSelect={(value) => update({ reliefStrength: value })}
          />
        </View>
      </View>
      <View style={styles.grid}>
        <View style={styles.half}>
          <Action
            icon={playing ? 'pause' : 'sun'}
            label={t(playing ? 'app.imagery.sunPause' : 'app.imagery.sunPlay')}
            selected={playing}
            onPress={() => reliefView.update({ playing: !playing })}
          />
        </View>
        <View style={styles.half}>
          <Action icon="turnLight" label={t('app.imagery.sunTurn')} onPress={reliefView.turn} />
        </View>
        <View style={styles.full}>
          <Action
            icon="contrast"
            label={t('app.imagery.reliefOnly')}
            selected={settings.reliefOnly}
            onPress={() => update({ reliefOnly: !settings.reliefOnly })}
          />
        </View>
      </View>
    </>
  );
}

function Label({ children }: { children: string }) {
  return (
    <AppText variant="small" muted style={styles.label}>
      {children}
    </AppText>
  );
}

function Action({
  label,
  icon,
  small,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  icon?: IconName;
  small?: boolean;
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const color = selected ? theme.onPrimary : theme.text;
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      aria-pressed={selected}
      disabled={disabled}
      hitSlop={4}
      onDark={selected}
      onPress={onPress}
      style={[
        styles.action,
        small && styles.actionSmall,
        {
          backgroundColor: selected ? theme.primary : 'transparent',
          borderColor: selected ? theme.primary : theme.border,
        },
      ]}>
      {icon && <Icon name={icon} color={color} size={16} />}
      {/* Two lines, so that longer translations are not cut off. */}
      <AppText numberOfLines={2} style={[styles.text, { color }]}>
        {label}
      </AppText>
    </Tappable>
  );
}

const styles = StyleSheet.create({
  modes: { flexDirection: 'row', gap: 4 },
  mode: {
    flex: 1,
    minHeight: 58,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 2,
    borderRadius: radius.m,
    overflow: 'hidden',
  },
  modeLabel: { fontSize: 11, lineHeight: 14, fontWeight: '700', textAlign: 'center' },
  modeBadge: {
    position: 'absolute',
    right: -6,
    bottom: -3,
    width: 13,
    height: 13,
    borderRadius: 7,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: { borderRadius: radius.l, overflow: 'hidden' },
  header: {
    height: HEADER_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    paddingLeft: space.m,
    paddingRight: space.xs,
  },
  title: { flex: 1, fontSize: 16, fontWeight: '800' },
  close: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  body: { padding: PADDING, gap: PADDING },
  footer: {
    flexDirection: 'row',
    gap: space.xs,
    padding: PADDING,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  section: { gap: space.s },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  lidar: { paddingTop: PADDING, borderTopWidth: StyleSheet.hairlineWidth },
  flex: { flex: 1 },
  strong: { fontWeight: '700' },
  label: { fontWeight: '600' },
  choice: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  choiceLabel: { width: 76 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  half: { flexGrow: 1, flexBasis: '45%' },
  full: { flexGrow: 1, flexBasis: '100%' },
  yearLine: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  yearRow: { gap: space.xs },
  year: { minWidth: 60 },
  action: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: space.s,
    borderRadius: radius.m,
    borderWidth: 1,
    overflow: 'hidden',
  },
  actionSmall: { minHeight: 32, borderRadius: radius.pill, paddingHorizontal: space.m },
  text: { flexShrink: 1, fontSize: 13, lineHeight: 18, fontWeight: '600', textAlign: 'center' },
});
