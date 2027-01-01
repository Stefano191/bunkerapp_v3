import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Keyboard,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  View,
  type LayoutRectangle,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { Banner } from '@/components/banner';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { Segments } from '@/components/segments';
import { Surface } from '@/components/surface';
import { Tappable } from '@/components/tappable';
import { TextField } from '@/features/contributions/common';
import { formatCoordinates } from '@/domain/geo';
import { parsePosition } from '@/features/contributions/new-location-form';
import { distanceUnits } from '@/i18n/format';
import type { Padding } from '@/features/map/map-contract';
import { usesSideCard, type Size } from '@/features/map/pick-area';
import { useSettings } from '@/state/settings';
import { radius, space, useTheme } from '@/theme';

import { LINE_KINDS, LINE_WIDTHS, type AddPlace } from './use-add-place';

/** A width, which is too small for the rounding of distances. */
export const formatMetres = (metres: number) => `${metres} ${distanceUnits().m}`;

/** The size of what was drawn, with the width for a line. */
export const describeDrawing = (add: AddPlace) =>
  add.mode === 'line' && add.drawing
    ? `${add.sizeLabel} · ${formatMetres(add.drawing.widthMetres)}`
    : add.sizeLabel;

/** Instructions and actions while the pin is being placed or the line drawn. */
export function PickCard({ add, onConfirm }: { add: AddPlace; onConfirm: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { settings, update } = useSettings();
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const typed = parsePosition(text);
  const satellite = settings.mapStyle.startsWith('satellite');
  const drawing = add.mode !== 'point';
  const hint = { point: 'app.add.pickHint', line: 'app.add.drawHint', area: 'app.add.areaHint' };
  const confirm = { point: 'app.add.confirm', line: 'app.add.useDrawing', area: 'app.add.useArea' };

  const satelliteButton = (
    <Button
      label={t('map_styles_popup.items.satellite')}
      icon="layers"
      pill
      selected={satellite}
      onPress={() => update({ mapStyle: satellite ? 'day-navigation' : 'satellite-google' })}
      style={styles.flex}
    />
  );
  const locateButton = (
    <Button
      label={t(add.locating ? 'app.map.locating' : 'app.map.myLocation')}
      icon="locate"
      pill
      loading={add.locating}
      onPress={add.locate}
      style={styles.flex}
    />
  );

  return (
    <Surface style={styles.card}>
      <View style={styles.titleRow}>
        <View style={styles.flex}>
          <AppText variant="heading">{t('new_location.picker.steps.0.title')}</AppText>
          <AppText variant="small" muted accessibilityLiveRegion="polite">
            {/* With enough points the shape can be adjusted. */}
            {t(drawing && add.canConfirm ? 'app.add.editHint' : hint[add.mode])}
          </AppText>
        </View>
        <Button label={t('app.common.close')} icon="close" iconOnly pill small onPress={add.cancel} />
      </View>

      {add.discarding && (
        <Banner
          message={t('app.add.discard')}
          action={{ label: t('app.add.discardAction'), onPress: add.discard }}
          onDismiss={add.keep}
        />
      )}

      {/* Scrolls when the screen is too low for the whole card. */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled">
        <Segments
          options={[
            { value: 'point', label: t('app.add.modePoint'), icon: 'pin' },
            { value: 'line', label: t('app.add.modeDraw'), icon: 'edit' },
            { value: 'area', label: t('app.add.modeArea'), icon: 'area' },
          ]}
          selected={add.mode}
          onSelect={add.setMode}
        />

        {add.tooFar && (
          <Banner
            message={t('app.add.zoomHint')}
            action={{ label: t('app.map.zoomIn'), onPress: add.zoomIn }}
          />
        )}

        {drawing ? (
          <DrawControls add={add} />
        ) : (
          <>
            <Tappable
              accessibilityRole="button"
              accessibilityLabel={t('app.add.typeCoordinates')}
              accessibilityState={{ expanded: typing }}
              onPress={() => setTyping(!typing)}
              style={[styles.coordinates, { backgroundColor: theme.surfaceMuted }]}>
              <Icon name="pin" color={theme.accent} size={18} />
              <AppText style={styles.mono}>{add.pin ? formatCoordinates(add.pin) : '—'}</AppText>
              <Icon name="edit" color={theme.textMuted} size={16} />
            </Tappable>

            {typing && (
              <View style={styles.row}>
                <View style={styles.flex}>
                  <TextField
                    label={t('app.add.typeCoordinates')}
                    placeholder="52.12345, 4.12345"
                    value={text}
                    autoFocus
                    autoCorrect={false}
                    onChangeText={setText}
                    onSubmitEditing={() => typed && add.placeAt(typed)}
                    error={
                      text.length > 6 && !typed ? t('app.add.coordinatesInvalid') : undefined
                    }
                  />
                </View>
                <Button
                  label={t('app.common.search')}
                  icon="search"
                  iconOnly
                  disabled={!typed}
                  onPress={() => typed && add.placeAt(typed)}
                  style={styles.go}
                />
              </View>
            )}
          </>
        )}

        {add.problem && <Banner message={t(add.problem)} />}

        <View style={styles.row}>
          {locateButton}
          {satelliteButton}
        </View>
      </ScrollView>
      <Button
        label={t(confirm[add.mode])}
        icon="check"
        variant="primary"
        pill
        disabled={!add.canConfirm}
        onPress={onConfirm}
      />
    </Surface>
  );
}

/** Room left above the card for the warnings and the pin, and less of it while typing. */
const PIN_ROOM = 150;
const TYPING_ROOM = 80;
const SIDE_WIDTH = 340;

/** Where the card goes over the map, and so how much of the map it leaves to the pin. */
export function usePickArea(picking: boolean, screen: Size, top: number) {
  const insets = useSafeAreaInsets();
  const [card, setCard] = useState<LayoutRectangle | null>(null);
  if (!picking && card) setCard(null);
  const side = usesSideCard(screen);
  const covered: Padding | null =
    picking && card
      ? {
          top: Math.max(top, insets.top),
          left: side ? card.x + card.width : insets.left,
          right: insets.right,
          bottom: side ? 0 : screen.height - card.y,
        }
      : null;
  return { side, covered, onCardLayout: setCard };
}

/** Holds the card at the bottom, or beside the map, above the keyboard. */
export function PickFrame({
  side,
  style,
  onLayout,
  children,
}: {
  side: boolean;
  style?: StyleProp<ViewStyle>;
  onLayout: (layout: LayoutRectangle) => void;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setKeyboard(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setKeyboard(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  const room = side ? space.s : keyboard ? TYPING_ROOM : PIN_ROOM;

  return (
    <KeyboardAvoidingView
      behavior="padding"
      style={[styles.frame, { paddingTop: insets.top + room }]}>
      <View
        testID="pick-card"
        style={[styles.holder, side && [styles.side, { marginLeft: insets.left }], style]}
        onLayout={({ nativeEvent: { layout } }) => onLayout(layout)}>
        {children}
      </View>
    </KeyboardAvoidingView>
  );
}

/** Brings the pin back when it has gone off the screen or behind the card. */
export function ShowPin({ add, covered }: { add: AddPlace; covered: Padding | null }) {
  const { t } = useTranslation();
  if (!add.lost || !covered) return null;
  return (
    <View
      style={[
        styles.lost,
        { left: covered.left, right: covered.right, bottom: covered.bottom + space.xs },
      ]}>
      <Button label={t('app.add.showPin')} icon="pin" variant="primary" pill onPress={add.showPin} />
    </View>
  );
}

/**
 * What there is to say about the pin, at the top of the map, out of the card's way.
 */
export function PinNotices({ add }: { add: AddPlace }) {
  const { t } = useTranslation();
  if (add.mode !== 'point') return null;
  return (
    <>
      {add.accuracy != null && (
        <Banner
          message={t('new_location.picker.steps.0.accuracy', {
            accuracy: Math.round(add.accuracy),
          })}
        />
      )}
      {add.roughGps && <Banner message={t('app.add.gpsRough')} />}
      {add.nearby.length > 0 && (
        <Banner message={t('app.add.nearby', { names: add.nearby.join(', ') })} />
      )}
    </>
  );
}

/** Size so far, taking points back, the kind of drawing and the width of a line. */
function DrawControls({ add }: { add: AddPlace }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const count = add.points.length;
  const width = add.lineWidth;

  return (
    <>
      <View style={styles.actions}>
        <View
          style={[styles.coordinates, styles.flex, { backgroundColor: theme.surfaceMuted }]}>
          <Icon name="measure" color={theme.accent} size={18} />
          <AppText style={styles.mono} accessibilityLiveRegion="polite">
            {t('app.add.length', { length: add.sizeLabel, points: count })}
          </AppText>
        </View>
        {add.selected !== null && (
          <Button
            label={t('app.add.removePoint')}
            icon="minus"
            iconOnly
            pill
            selected
            onPress={add.removePoint}
          />
        )}
        <Button
          label={t('app.add.undo')}
          icon="uturnLeft"
          iconOnly
          pill
          disabled={add.history.length === 0}
          onPress={add.undo}
        />
        <Button
          label={t('app.add.clearDrawing')}
          icon="trash"
          iconOnly
          pill
          disabled={count === 0}
          onPress={add.clearPoints}
        />
      </View>

      <View style={styles.actions}>
        {add.mode === 'line' && (
          <>
            <AppText variant="small" muted style={styles.label}>
              {t('app.add.width')}
            </AppText>
            <Button
              label={`${t('app.add.width')} −`}
              icon="minus"
              iconOnly
              pill
              small
              repeat
              disabled={width <= LINE_WIDTHS.min}
              onPress={() => add.stepLineWidth(-1)}
            />
            <AppText style={styles.width}>{formatMetres(width)}</AppText>
            <Button
              label={`${t('app.add.width')} +`}
              icon="plus"
              iconOnly
              pill
              small
              repeat
              disabled={width >= LINE_WIDTHS.max}
              onPress={() => add.stepLineWidth(1)}
            />
          </>
        )}
        <View style={styles.flex}>
          <Segments
            options={LINE_KINDS.map((value) => ({ value, label: t(`app.add.${value}`) }))}
            selected={add.lineKind}
            onSelect={add.setLineKind}
          />
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  card: { flexShrink: 1, padding: space.m, gap: space.s, borderRadius: radius.l },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { gap: space.s },
  frame: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'flex-end',
    pointerEvents: 'box-none',
  },
  holder: { flexShrink: 1, padding: space.s, pointerEvents: 'box-none' },
  side: { width: SIDE_WIDTH, maxWidth: '55%', alignSelf: 'flex-start' },
  lost: { position: 'absolute', alignItems: 'center', pointerEvents: 'box-none' },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.s },
  flex: { flex: 1 },
  coordinates: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    paddingHorizontal: space.m,
    minHeight: 44,
    borderRadius: radius.m,
    overflow: 'hidden',
  },
  mono: { flex: 1, fontVariant: ['tabular-nums'], fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.s },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  label: { fontWeight: '600' },
  width: { minWidth: 40, textAlign: 'center', fontVariant: ['tabular-nums'], fontWeight: '700' },
  go: { marginTop: 20 },
});
