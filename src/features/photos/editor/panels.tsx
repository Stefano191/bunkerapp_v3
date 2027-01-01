/** The settings of each editing tool, shown below or beside the photo. */
import { ImageFormat } from '@shopify/react-native-skia';
import { Image } from 'expo-image';
import type { TFunction } from 'i18next';
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Icon, type IconName } from '@/components/icon';
import { Tappable } from '@/components/tappable';
import { formatNumber } from '@/i18n/format';
import { DARK, radius, space } from '@/theme';

import { finePointer } from '../pointer';
import { Action, Chip, Slider } from './controls';
import { limitSize, type Size } from './geometry';
import { JPEG_QUALITY } from './limits';
import type { DrawSettings } from './preview';
import { estimateBytes, paintResult, type Scene } from './render';
import {
  ADJUSTMENTS,
  chooseRatio,
  effectiveCrop,
  FILTER_IDS,
  flipState,
  outputSize,
  RATIOS,
  resizeOptions,
  STRAIGHTEN_LIMIT,
  turnState,
  type AdjustmentKey,
  type EditState,
  type RatioId,
} from './state';

export type PanelProps = {
  state: EditState;
  source: Size;
  wide: boolean;
  onDraft: (state: EditState) => void;
  onCommit: (state: EditState) => void;
};

/** Chips that wrap beside the photo and scroll below it. */
function Row({ wide, children }: { wide: boolean; children: ReactNode }) {
  if (wide) return <View style={styles.wrap}>{children}</View>;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.scroll}>
      {children}
    </ScrollView>
  );
}

// --- Crop ----------------------------------------------------------------------

function Shape({ ratio, selected }: { ratio: RatioId; selected: boolean }) {
  if (ratio === 'free' || ratio === 'original') return null;
  const [width, height] = ratio.split(':').map(Number);
  const scale = 15 / Math.max(width, height);
  return (
    <View
      style={[
        styles.shape,
        {
          width: Math.max(7, width * scale),
          height: Math.max(7, height * scale),
          borderColor: selected ? DARK.onPrimary : DARK.text,
        },
      ]}
    />
  );
}

export function CropPanel({
  state,
  source,
  wide,
  round,
  onDraft,
  onCommit,
}: PanelProps & { round?: boolean }) {
  const { t } = useTranslation();
  const name = (ratio: RatioId) =>
    ratio === 'free' || ratio === 'original' || ratio === '1:1'
      ? t(`app.editor.crop.${ratio === '1:1' ? 'square' : ratio}`)
      : ratio;
  return (
    <View style={styles.panel}>
      {!round && (
        <Row wide={wide}>
          {RATIOS.map((ratio) => (
            <Chip
              key={ratio}
              label={name(ratio)}
              selected={state.ratio === ratio}
              onPress={() => onCommit(chooseRatio(state, source, ratio))}>
              <Shape ratio={ratio} selected={state.ratio === ratio} />
            </Chip>
          ))}
        </Row>
      )}
      <Slider
        label={t('app.editor.crop.straighten')}
        value={state.angle}
        min={-STRAIGHTEN_LIMIT}
        max={STRAIGHTEN_LIMIT}
        step={0.5}
        format={(value) => `${formatNumber(value)}°`}
        onChange={(angle) => onDraft({ ...state, angle })}
        onCommit={(angle) => onCommit({ ...state, angle })}
      />
      <View style={styles.turns}>
        <Action
          caption
          icon="rotateLeft"
          label={t('app.editor.crop.rotateLeft')}
          onPress={() => onCommit(turnState(state, -1))}
        />
        <Action
          caption
          icon="rotateRight"
          label={t('app.editor.crop.rotateRight')}
          onPress={() => onCommit(turnState(state, 1))}
        />
        <Action
          caption
          icon="flipH"
          label={t('app.editor.crop.flipHorizontal')}
          onPress={() => onCommit(flipState(state, 'horizontal'))}
        />
        <Action
          caption
          icon="flipV"
          label={t('app.editor.crop.flipVertical')}
          onPress={() => onCommit(flipState(state, 'vertical'))}
        />
      </View>
    </View>
  );
}

// --- Adjustments -----------------------------------------------------------------

const ADJUST_ICONS: Record<AdjustmentKey, IconName> = {
  brightness: 'sun',
  contrast: 'contrast',
  saturation: 'saturation',
  warmth: 'warmth',
  vignette: 'vignette',
};

export function AdjustPanel({
  state,
  wide,
  onDraft,
  onCommit,
  chosen,
  onChoose,
}: PanelProps & { chosen: AdjustmentKey; onChoose: (key: AdjustmentKey) => void }) {
  const { t } = useTranslation();
  const slider = (key: AdjustmentKey) => {
    const withValue = (value: number) => ({
      ...state,
      adjust: { ...state.adjust, [key]: value / 100 },
    });
    return (
      <Slider
        key={key}
        label={t(`app.editor.adjust.${key}`)}
        value={Math.round(state.adjust[key] * 100)}
        min={key === 'vignette' ? 0 : -100}
        max={100}
        onChange={(value) => onDraft(withValue(value))}
        onCommit={(value) => onCommit(withValue(value))}
      />
    );
  };
  if (wide) return <View style={styles.panel}>{ADJUSTMENTS.map(slider)}</View>;
  return (
    <View style={styles.panel}>
      {slider(chosen)}
      <View style={styles.turns}>
        {ADJUSTMENTS.map((key) => (
          <View key={key} style={styles.adjustment}>
            <Action
              caption
              icon={ADJUST_ICONS[key]}
              label={t(`app.editor.adjust.${key}`)}
              selected={key === chosen}
              onPress={() => onChoose(key)}
            />
            {state.adjust[key] !== 0 && <View style={styles.dot} />}
          </View>
        ))}
      </View>
    </View>
  );
}

// --- Filters ---------------------------------------------------------------------

export function FilterPanel({
  state,
  source,
  wide,
  thumbnails,
  onDraft,
  onCommit,
}: PanelProps & { thumbnails: Scene }) {
  const { t } = useTranslation();
  const [previews, setPreviews] = useState<Partial<Record<string, string>>>({});
  // Only the framing changes the previews.
  const framing = JSON.stringify([state.crop, state.turns, state.flip, state.angle]);

  const render = useEffectEvent(() => {
    const size = limitSize(effectiveCrop(state, source), { longEdge: 160 });
    const next: Record<string, string> = {};
    for (const filter of FILTER_IDS) {
      const edit = { ...state, filter, strength: 1, marks: [] };
      const image = paintResult(thumbnails, edit, size);
      next[filter] = `data:image/jpeg;base64,${image.encodeToBase64(ImageFormat.JPEG, 80)}`;
      image.dispose();
    }
    setPreviews(next);
  });
  useEffect(() => {
    const timer = setTimeout(render, 30);
    return () => clearTimeout(timer);
  }, [framing, thumbnails]);

  const choices = FILTER_IDS.map((filter) => {
    const selected = state.filter === filter;
    return (
      <Tappable
        key={filter}
        onDark
        accessibilityRole="button"
        accessibilityLabel={t(`app.editor.filters.${filter}`)}
        accessibilityState={{ selected }}
        aria-pressed={selected}
        onPress={() => onCommit({ ...state, filter, strength: 1 })}
        style={styles.filter}>
        <View style={[styles.preview, selected && styles.previewSelected]}>
          <Image source={previews[filter]} contentFit="cover" style={styles.fill} />
        </View>
        <AppText style={[styles.filterName, selected && styles.filterChosen]} numberOfLines={1}>
          {t(`app.editor.filters.${filter}`)}
        </AppText>
      </Tappable>
    );
  });

  return (
    <View style={styles.panel}>
      {state.filter !== 'none' ? (
        <Slider
          label={t('app.editor.filters.strength')}
          value={Math.round(state.strength * 100)}
          min={0}
          max={100}
          reset={100}
          onChange={(value) => onDraft({ ...state, strength: value / 100 })}
          onCommit={(value) => onCommit({ ...state, strength: value / 100 })}
        />
      ) : (
        // Below the photo, choosing a filter must not make the photo jump.
        !wide && <View style={styles.sliderSpace} />
      )}
      <Row wide={wide}>{choices}</Row>
    </View>
  );
}

// --- Drawing ---------------------------------------------------------------------

const TOOLS: { kind: DrawSettings['kind']; icon: IconName; name: string }[] = [
  { kind: 'pen', icon: 'pen', name: 'pen' },
  { kind: 'arrow', icon: 'arrowShape', name: 'arrow' },
  { kind: 'ellipse', icon: 'circleShape', name: 'circle' },
  { kind: 'rect', icon: 'squareShape', name: 'rectangle' },
  { kind: 'blur', icon: 'blur', name: 'blur' },
  { kind: 'pixelate', icon: 'pixelate', name: 'pixelate' },
];

export const COLORS = [
  '#ff3b30',
  '#ff9500',
  '#ffd60a',
  '#34c759',
  '#0a84ff',
  '#ffffff',
  '#000000',
];

export function DrawPanel({
  state,
  wide,
  onCommit,
  drawing,
  onDrawing,
}: PanelProps & { drawing: DrawSettings; onDrawing: (drawing: DrawSettings) => void }) {
  const { t } = useTranslation();
  const soft = drawing.kind === 'blur' || drawing.kind === 'pixelate';
  // Sliders run 1 to 20; the stored sizes are shares of the photo.
  const size = Math.round(soft ? (drawing.brush - 0.012) / 0.006 : drawing.width / 0.0012);
  return (
    <View style={styles.panel}>
      <View style={[styles.turns, wide && styles.grid]}>
        {TOOLS.map(({ kind, icon, name }) => (
          <View key={kind} style={wide && styles.third}>
            <Action
              caption={wide}
              icon={icon}
              label={t(`app.editor.draw.${name}`)}
              selected={drawing.kind === kind}
              onPress={() => onDrawing({ ...drawing, kind })}
            />
          </View>
        ))}
      </View>
      {soft ? (
        <AppText variant="small" style={styles.hint}>
          {t('app.editor.draw.privacyHint')}
        </AppText>
      ) : (
        <View style={styles.colors}>
          {COLORS.map((color, index) => (
            <Tappable
              key={color}
              accessibilityRole="button"
              accessibilityLabel={t('app.editor.draw.color', { number: index + 1 })}
              accessibilityState={{ selected: drawing.color === color }}
              aria-pressed={drawing.color === color}
              hitSlop={4}
              onPress={() => onDrawing({ ...drawing, color })}
              style={[styles.swatchRing, drawing.color === color && styles.swatchChosen]}>
              <View style={[styles.swatch, { backgroundColor: color }]} />
            </Tappable>
          ))}
        </View>
      )}
      <Slider
        label={t(soft ? 'app.editor.draw.brush' : 'app.editor.draw.thickness')}
        value={size}
        min={1}
        max={20}
        reset={soft ? 9 : 5}
        onChange={(value) =>
          onDrawing(
            soft ? { ...drawing, brush: 0.012 + value * 0.006 } : { ...drawing, width: value * 0.0012 },
          )
        }
        onCommit={(value) =>
          onDrawing(
            soft ? { ...drawing, brush: 0.012 + value * 0.006 } : { ...drawing, width: value * 0.0012 },
          )
        }
      />
      <View style={styles.footnote}>
        <AppText variant="small" style={[styles.hint, styles.grow]}>
          {t(finePointer() ? 'app.editor.draw.zoomHintMouse' : 'app.editor.draw.zoomHintTouch')}
        </AppText>
        {state.marks.length > 0 && (
          <Chip
            icon="trash"
            label={t('app.editor.draw.clear')}
            onPress={() => onCommit({ ...state, marks: [] })}
          />
        )}
      </View>
    </View>
  );
}

// --- Size ------------------------------------------------------------------------

const readableSize = (bytes: number, t: TFunction) =>
  bytes >= 1_000_000
    ? t('app.editor.size.megabytes', {
        number: formatNumber(bytes / 1_000_000, { maximumFractionDigits: 1 }),
      })
    : t('app.editor.size.kilobytes', {
        number: formatNumber(Math.max(1, Math.round(bytes / 1000))),
      });

export function SizePanel({
  state,
  source,
  scene,
  limits,
  onCommit,
}: PanelProps & { scene: Scene; limits: { maxLongEdge?: number; maxWidth?: number } }) {
  const { t } = useTranslation();
  const [estimates, setEstimates] = useState<number[]>([]);
  const full = outputSize({ ...state, longEdge: null }, source, limits);
  const options = resizeOptions(full).map((longEdge) => ({
    longEdge,
    size: outputSize({ ...state, longEdge }, source, limits),
  }));
  const chosen = options.findLast(
    (o) => o.longEdge === null || (state.longEdge !== null && o.longEdge >= state.longEdge),
  );
  const result = JSON.stringify([{ ...state, longEdge: null }, options.map((o) => o.size)]);

  const measure = useEffectEvent(() =>
    setEstimates(
      options.map((o) => estimateBytes(scene, state, o.size, ImageFormat.JPEG, JPEG_QUALITY)),
    ),
  );
  useEffect(() => {
    const timer = setTimeout(measure, 60);
    return () => clearTimeout(timer);
  }, [result, scene]);

  return (
    <View style={styles.panel}>
      <View style={styles.sizes}>
        {options.map(({ longEdge, size }, index) => {
          const selected = chosen?.longEdge === longEdge;
          const title = longEdge === null ? t('app.editor.size.largest') : `${longEdge} px`;
          const pixels = t('app.editor.size.pixels', { width: size.width, height: size.height });
          const weight = estimates[index]
            ? t('app.editor.size.approx', { size: readableSize(estimates[index], t) })
            : '…';
          return (
            <Tappable
              key={longEdge ?? 'full'}
              onDark
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              aria-checked={selected}
              accessibilityLabel={`${title}, ${pixels}, ${weight}`}
              onPress={() => onCommit({ ...state, longEdge })}
              style={[styles.sizeRow, selected && styles.sizeChosen]}>
              <View style={[styles.radio, selected && styles.radioChosen]}>
                {selected && <Icon name="check" color={DARK.onPrimary} size={13} />}
              </View>
              <AppText variant="small" style={[styles.sizeTitle, styles.light]}>
                {title}
              </AppText>
              <AppText variant="small" style={styles.hint}>
                {pixels}
              </AppText>
              <AppText variant="small" style={styles.weight}>
                {weight}
              </AppText>
            </Tappable>
          );
        })}
      </View>
      <AppText variant="small" style={styles.hint}>
        {t('app.editor.size.hint')}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space.m, alignSelf: 'stretch' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  scroll: { gap: space.s, flexGrow: 1, justifyContent: 'center', paddingHorizontal: 2 },
  shape: { borderWidth: 1.5, borderRadius: 2 },
  turns: { flexDirection: 'row', justifyContent: 'space-around', flexWrap: 'wrap', gap: space.xs },
  grid: { justifyContent: 'flex-start', rowGap: space.m, columnGap: 0 },
  third: { width: '33.3%', alignItems: 'center' },
  adjustment: { alignItems: 'center' },
  dot: {
    position: 'absolute',
    top: 2,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: DARK.location,
  },
  filter: { alignItems: 'center', gap: space.xs, width: 78, borderRadius: radius.s },
  preview: {
    width: 72,
    height: 72,
    borderRadius: radius.s,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: DARK.surfaceMuted,
  },
  previewSelected: { borderColor: DARK.accent },
  fill: { width: '100%', height: '100%' },
  filterName: { color: DARK.textMuted, fontSize: 12, lineHeight: 16 },
  filterChosen: { color: DARK.accent, fontWeight: '700' },
  sliderSpace: { height: 60 },
  colors: { flexDirection: 'row', justifyContent: 'center', gap: space.s, flexWrap: 'wrap' },
  swatchRing: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchChosen: { borderColor: '#ffffff' },
  swatch: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  footnote: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 40 },
  grow: { flex: 1 },
  hint: { color: DARK.textMuted },
  light: { color: DARK.text },
  sizes: { gap: space.xs },
  sizeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    minHeight: 40,
    paddingHorizontal: space.m,
    borderRadius: radius.s,
    borderWidth: 1,
    borderColor: DARK.border,
    overflow: 'hidden',
  },
  sizeChosen: { borderColor: DARK.accent, backgroundColor: DARK.surfaceMuted },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: DARK.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioChosen: { borderColor: DARK.primary, backgroundColor: DARK.primary },
  sizeTitle: { fontWeight: '700', minWidth: 68 },
  weight: { color: DARK.location, marginLeft: 'auto', fontVariant: ['tabular-nums'] },
});
