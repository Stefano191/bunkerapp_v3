/**
 * The photo editor: crop and straighten, adjust, filter, draw and hide, resize.
 * Edits are non-destructive; the result is rendered from the original on Apply.
 */
import { ImageFormat, type SkImage } from '@shopify/react-native-skia';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { Icon, type IconName } from '@/components/icon';
import { Tappable } from '@/components/tappable';
import { tick } from '@/services/haptics';
import { DARK, radius, space, WIDE_BREAKPOINT } from '@/theme';

import { finePointer } from '../pointer';
import { useModalKeys } from '../use-modal-keys';
import { Action } from './controls';
import type { Size } from './geometry';
import { JPEG_QUALITY, PREVIEW_EDGE } from './limits';
import { AdjustPanel, CropPanel, DrawPanel, FilterPanel, SizePanel, type PanelProps } from './panels';
import { Preview, type DrawSettings, type Tool } from './preview';
import { downscale, makeSoft, renderResult, type Scene } from './render';
import { loadPhoto, savePhoto } from './source';
import {
  chooseRatio,
  commit,
  flipState,
  INITIAL_STATE,
  isUntouched,
  outputSize,
  redo,
  sameState,
  startHistory,
  turnState,
  undo,
  type AdjustmentKey,
  type EditState,
  type History,
} from './state';
import type { EditorProps } from './types';

const TABS: { tool: Tool; icon: IconName; key: string }[] = [
  { tool: 'crop', icon: 'crop', key: 'c' },
  { tool: 'adjust', icon: 'adjust', key: 'a' },
  { tool: 'filter', icon: 'effects', key: 'f' },
  { tool: 'draw', icon: 'brush', key: 'd' },
  { tool: 'size', icon: 'resize', key: 's' },
];

const DEFAULT_DRAWING: DrawSettings = { kind: 'pen', color: '#ff3b30', width: 0.006, brush: 0.066 };

/** A scene whose blurred and pixelated copies are made once. */
function sceneFor(photo: SkImage, source: Size): Scene & { dispose: () => void } {
  const softened = new Map<string, SkImage>();
  return {
    photo,
    source,
    soft: (kind, blocks) => {
      const key = `${kind}:${blocks}`;
      let image = softened.get(key);
      if (!image) {
        image = makeSoft(photo, source, kind, blocks);
        softened.set(key, image);
      }
      return image;
    },
    dispose: () => softened.forEach((image) => image !== photo && image.dispose()),
  };
}

const smaller = (image: SkImage, edge: number) => {
  const scale = Math.min(1, edge / Math.max(image.width(), image.height()));
  return scale < 1
    ? downscale(image, Math.round(image.width() * scale), Math.round(image.height() * scale))
    : image;
};

type Loaded = {
  master: SkImage;
  source: Size;
  scene: Scene;
  thumbnails: Scene;
  /** As opened, and as "Reset" returns to. */
  start: EditState;
  blank: EditState;
};

export default function Editor({ asset, options = {}, onApply, onCancel, backRef }: EditorProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const wide = useWindowDimensions().width >= WIDE_BREAKPOINT;
  const [original] = useState(() => asset.edit?.original ?? asset);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [history, setHistory] = useState<History | null>(null);
  const [draft, setDraft] = useState<EditState | null>(null);
  const [tool, setTool] = useState<Tool>('crop');
  const [drawing, setDrawing] = useState(DEFAULT_DRAWING);
  const [adjusting, setAdjusting] = useState<AdjustmentKey>('brightness');
  const [comparing, setComparing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState(false);
  const opened = useRef({ state: asset.edit?.state, round: options.round });

  useEffect(() => {
    let active = true;
    const images = new Set<SkImage>();
    const scenes: { dispose: () => void }[] = [];
    // Freed after the canvas that shows them is gone.
    const release = () =>
      setTimeout(() => {
        scenes.forEach((scene) => scene.dispose());
        images.forEach((image) => image.dispose());
      }, 800);
    loadPhoto(original)
      .then((master) => {
        images.add(master);
        if (!active) return void release();
        const source = { width: master.width(), height: master.height() };
        const proxy = smaller(master, PREVIEW_EDGE);
        const tiny = smaller(proxy, 320);
        images.add(proxy).add(tiny);
        const scene = sceneFor(proxy, source);
        const thumbnails = sceneFor(tiny, source);
        scenes.push(scene, thumbnails);
        const blank = opened.current.round
          ? chooseRatio(INITIAL_STATE, source, '1:1')
          : INITIAL_STATE;
        const start = opened.current.state ?? blank;
        setLoaded({ master, source, scene, thumbnails, start, blank });
        setHistory(startHistory(start));
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
      release();
    };
  }, [original]);

  const state = draft ?? history?.present;
  const dirty = Boolean(history && loaded && !sameState(history.present, loaded.start));

  const change = (next: EditState) => {
    setDraft(null);
    setHistory((current) => current && commit(current, next));
  };
  const step = (move: (current: History) => History) => {
    setDraft(null);
    setHistory((current) => current && move(current));
    tick();
  };

  const cancel = () => {
    // The photo is being written; it arrives in a moment.
    if (saving) return;
    if (confirming) setConfirming(false);
    else if (dirty) setConfirming(true);
    else onCancel();
  };
  useEffect(() => {
    backRef.current = cancel;
  });

  const limits = { maxWidth: options.maxWidth, maxLongEdge: options.maxLongEdge };

  const apply = async () => {
    if (saving || !history || !loaded) return;
    const edit = history.present;
    // Nothing new: keep the photo as it was.
    if (asset.edit && sameState(edit, asset.edit.state)) return onCancel();
    if (!options.round && isUntouched(edit, loaded.source)) return onApply(original);
    setSaving(true);
    setProblem(false);
    // Lets the spinner show before the photo is rendered.
    await new Promise((resolve) => setTimeout(resolve, 60));
    try {
      const size = outputSize(edit, loaded.source, limits);
      const full = sceneFor(loaded.master, loaded.source);
      const image = renderResult(full, edit, size);
      const bytes = image.encodeToBytes(ImageFormat.JPEG, JPEG_QUALITY);
      image.dispose();
      full.dispose();
      const saved = await savePhoto(bytes);
      tick('success');
      onApply({
        ...original,
        uri: saved.uri,
        file: saved.file,
        width: size.width,
        height: size.height,
        mimeType: 'image/jpeg',
        fileName: 'photo.jpg',
        fileSize: bytes.length,
        assetId: null,
        base64: null,
        exif: null,
        edit: { original, state: edit },
      });
    } catch {
      setProblem(true);
      setSaving(false);
    }
  };

  useModalKeys((event) => {
    if (saving || !state || !loaded) return false;
    const target = event.target as HTMLElement;
    const key = event.key.toLowerCase();
    if (event.ctrlKey || event.metaKey) {
      if (key === 'z') step(event.shiftKey ? redo : undo);
      else if (key === 'y') step(redo);
      else if (key === 'enter') apply();
      else return false;
      return true;
    }
    if (event.altKey) return false;
    const tab = TABS.find((entry) => entry.key === key);
    if (tab) setTool(tab.tool);
    else if (key === 'r') change(turnState(state, event.shiftKey ? -1 : 1));
    else if (key === 'h') change(flipState(state, 'horizontal'));
    else if (key === 'o') setComparing(true);
    else if ((key === '[' || key === ']') && tool === 'draw') {
      const factor = key === ']' ? 1.25 : 0.8;
      setDrawing((d) => ({
        ...d,
        width: Math.min(0.024, Math.max(0.0012, d.width * factor)),
        brush: Math.min(0.132, Math.max(0.018, d.brush * factor)),
      }));
    } else if (
      key === 'enter' &&
      !target.closest?.('[role="button"],[role="tab"],[role="radio"],[role="slider"],button,input')
    ) {
      apply();
    } else return false;
    return true;
  });
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const release = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'o') setComparing(false);
    };
    window.addEventListener('keyup', release);
    return () => window.removeEventListener('keyup', release);
  }, []);

  const ready = Boolean(loaded && history && state);
  const result = loaded && state ? outputSize(state, loaded.source, limits) : null;
  // Read through guards only: the compiler evaluates property paths used in closures.
  const blank = loaded?.blank;
  const canReset = Boolean(history && blank && !sameState(history.present, blank));

  const historyButtons = (
    <>
      <Action
        icon="undo"
        label={t('app.editor.undo')}
        disabled={!history?.past.length}
        onPress={() => step(undo)}
      />
      <Action
        icon="redo"
        label={t('app.editor.redo')}
        disabled={!history?.future.length}
        onPress={() => step(redo)}
      />
      <Tappable
        onDark
        accessibilityRole="button"
        accessibilityLabel={t('app.editor.compare')}
        accessibilityHint={t('app.editor.compareHint')}
        disabled={!ready}
        onPressIn={() => setComparing(true)}
        onPressOut={() => setComparing(false)}
        style={[styles.hold, comparing && styles.holding]}>
        <Icon name="compare" color={DARK.text} size={22} />
      </Tappable>
      <Action
        icon="reset"
        label={t('app.editor.reset')}
        disabled={!canReset}
        onPress={() => blank && change(blank)}
      />
    </>
  );

  const applyButton = (
    <Tappable
      onDark
      accessibilityRole="button"
      accessibilityLabel={t('app.editor.apply')}
      disabled={!ready || saving}
      onPress={apply}
      style={styles.apply}>
      <Icon name="check" color={DARK.onPrimary} size={20} />
      <AppText style={styles.applyText}>{t('app.editor.apply')}</AppText>
    </Tappable>
  );

  const tabs = (
    <View accessibilityRole="tablist" style={styles.tabs}>
      {TABS.map((tab) => {
        const selected = tool === tab.tool;
        return (
          <Tappable
            key={tab.tool}
            onDark
            accessibilityRole="tab"
            accessibilityLabel={t(`app.editor.tools.${tab.tool}`)}
            accessibilityState={{ selected }}
            aria-selected={selected}
            onPress={() => setTool(tab.tool)}
            style={styles.tab}>
            <View style={[styles.tabIcon, selected && styles.tabSelected]}>
              <Icon name={tab.icon} color={selected ? DARK.onPrimary : DARK.textMuted} size={22} />
            </View>
            <AppText style={[styles.tabText, selected && styles.tabTextSelected]} numberOfLines={1}>
              {t(`app.editor.tools.${tab.tool}`)}
            </AppText>
          </Tappable>
        );
      })}
    </View>
  );

  const settings = loaded && state && (
    <ToolPanel
      tool={tool}
      loaded={loaded}
      state={state}
      wide={wide}
      round={options.round}
      limits={limits}
      drawing={drawing}
      onDrawing={setDrawing}
      adjusting={adjusting}
      onAdjusting={setAdjusting}
      onDraft={setDraft}
      onCommit={change}
    />
  );
  const panel = settings && (
    <Animated.View key={tool} entering={FadeIn.duration(160)}>
      {settings}
    </Animated.View>
  );

  const stage = (
    <View style={styles.stage}>
      {loaded && state ? (
        <Animated.View entering={FadeIn.duration(200)} style={styles.fill}>
          <Preview
            scene={loaded.scene}
            state={state}
            tool={tool}
            drawing={drawing}
            comparing={comparing}
            round={options.round}
            onDraft={setDraft}
            onCommit={change}
          />
        </Animated.View>
      ) : (
        <View style={styles.centred}>
          {failed ? (
            <AppText accessibilityRole="alert" style={styles.light}>
              {t('app.editor.failed')}
            </AppText>
          ) : (
            <ActivityIndicator size="large" color="#ffffff" />
          )}
        </View>
      )}
      {comparing && (
        <View style={styles.badge}>
          <AppText variant="small" style={styles.badgeText}>
            {t('app.editor.original')}
          </AppText>
        </View>
      )}
      {result && !comparing && (
        <View style={styles.dimensions}>
          <AppText variant="small" style={styles.dimensionsText}>
            {t('app.editor.size.pixels', { width: result.width, height: result.height })}
          </AppText>
        </View>
      )}
    </View>
  );

  return (
    <View style={[styles.screen, wide && styles.wide]}>
      <View style={styles.fill}>
        {!wide && (
          <View style={[styles.topBar, { paddingTop: insets.top + space.xs }]}>
            <Action icon="close" label={t('app.editor.cancel')} onPress={cancel} />
            <View style={styles.history}>{historyButtons}</View>
            {applyButton}
          </View>
        )}
        {stage}
        {!wide && (
          <View style={[styles.sheet, { paddingBottom: insets.bottom + space.xs }]}>
            <ScrollView style={styles.panelScroll} contentContainerStyle={styles.panelContent}>
              {panel}
            </ScrollView>
            {tabs}
          </View>
        )}
      </View>

      {wide && (
        <View
          style={[
            styles.side,
            { paddingTop: insets.top + space.s, paddingBottom: insets.bottom + space.s },
          ]}>
          <View style={styles.sideHead}>
            <AppText variant="heading" style={styles.light}>
              {t('app.editor.title')}
            </AppText>
            <Action icon="close" label={t('app.editor.cancel')} onPress={cancel} />
          </View>
          <View style={styles.toolbar}>{historyButtons}</View>
          {tabs}
          <ScrollView style={styles.fill} contentContainerStyle={styles.sideContent}>
            {panel}
          </ScrollView>
          {finePointer() && (
            <AppText variant="small" style={styles.shortcuts}>
              {t('app.editor.shortcuts')}
            </AppText>
          )}
          <View style={styles.footer}>
            <Tappable
              onDark
              accessibilityRole="button"
              accessibilityLabel={t('default.cancel')}
              onPress={cancel}
              style={styles.secondary}>
              <AppText style={styles.light}>{t('default.cancel')}</AppText>
            </Tappable>
            {applyButton}
          </View>
        </View>
      )}

      {saving && (
        <Animated.View entering={FadeIn} exiting={FadeOut} style={styles.overlay}>
          <ActivityIndicator size="large" color="#ffffff" />
          <AppText accessibilityLiveRegion="polite" style={styles.light}>
            {t('app.editor.saving')}
          </AppText>
        </Animated.View>
      )}
      {(confirming || problem) && (
        <Animated.View entering={FadeIn.duration(120)} style={styles.overlay}>
          <Animated.View entering={ZoomIn.duration(160)} role="alertdialog" style={styles.dialog}>
            <AppText variant="heading" style={styles.light}>
              {t(problem ? 'app.editor.applyFailed' : 'app.editor.discard.title')}
            </AppText>
            {!problem && <AppText style={styles.muted}>{t('app.editor.discard.text')}</AppText>}
            <View style={styles.dialogButtons}>
              <Tappable
                onDark
                accessibilityRole="button"
                accessibilityLabel={t(problem ? 'app.common.close' : 'app.editor.discard.keep')}
                onPress={() => (problem ? setProblem(false) : setConfirming(false))}
                style={styles.secondary}>
                <AppText style={styles.light}>
                  {t(problem ? 'app.common.close' : 'app.editor.discard.keep')}
                </AppText>
              </Tappable>
              {!problem && (
                <Tappable
                  onDark
                  accessibilityRole="button"
                  accessibilityLabel={t('app.editor.discard.confirm')}
                  onPress={onCancel}
                  style={styles.destructive}>
                  <AppText style={styles.light}>{t('app.editor.discard.confirm')}</AppText>
                </Tappable>
              )}
            </View>
          </Animated.View>
        </Animated.View>
      )}
    </View>
  );
}

/** The settings of the chosen tool. */
function ToolPanel({
  tool,
  loaded,
  round,
  limits,
  drawing,
  onDrawing,
  adjusting,
  onAdjusting,
  ...props
}: Omit<PanelProps, 'source'> & {
  tool: Tool;
  loaded: Loaded;
  round?: boolean;
  limits: { maxLongEdge?: number; maxWidth?: number };
  drawing: DrawSettings;
  onDrawing: (drawing: DrawSettings) => void;
  adjusting: AdjustmentKey;
  onAdjusting: (key: AdjustmentKey) => void;
}) {
  const panel = { ...props, source: loaded.source };
  switch (tool) {
    case 'crop':
      return <CropPanel {...panel} round={round} />;
    case 'adjust':
      return <AdjustPanel {...panel} chosen={adjusting} onChoose={onAdjusting} />;
    case 'filter':
      return <FilterPanel {...panel} thumbnails={loaded.thumbnails} />;
    case 'draw':
      return <DrawPanel {...panel} drawing={drawing} onDrawing={onDrawing} />;
    case 'size':
      return <SizePanel {...panel} scene={loaded.scene} limits={limits} />;
  }
}

const pill = {
  minHeight: 44,
  paddingHorizontal: space.l,
  borderRadius: radius.pill,
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'center',
  gap: space.xs,
  overflow: 'hidden',
} as const;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0b0d0f' },
  wide: { flexDirection: 'row' },
  fill: { flex: 1 },
  light: { color: DARK.text },
  muted: { color: DARK.textMuted },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.s,
    paddingBottom: space.xs,
  },
  history: { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 2 },
  hold: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  holding: { backgroundColor: DARK.surfaceMuted },
  apply: { ...pill, backgroundColor: DARK.primary },
  applyText: { color: DARK.onPrimary, fontWeight: '700' },
  secondary: { ...pill, backgroundColor: DARK.surfaceMuted },
  destructive: { ...pill, backgroundColor: '#b3261e' },
  stage: { flex: 1, overflow: 'hidden' },
  centred: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  badge: {
    position: 'absolute',
    top: space.s,
    alignSelf: 'center',
    paddingHorizontal: space.m,
    paddingVertical: space.xs,
    borderRadius: radius.pill,
    backgroundColor: DARK.location,
  },
  badgeText: { color: DARK.onLocation, fontWeight: '700' },
  dimensions: {
    position: 'absolute',
    left: space.s,
    bottom: space.xs,
    paddingHorizontal: space.s,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(0,0,0,0.55)',
    pointerEvents: 'none',
  },
  dimensionsText: { color: 'rgba(255,255,255,0.78)', fontVariant: ['tabular-nums'], fontSize: 12 },
  sheet: {
    backgroundColor: DARK.surface,
    borderTopLeftRadius: radius.l,
    borderTopRightRadius: radius.l,
    gap: space.xs,
  },
  panelScroll: { maxHeight: 230, flexGrow: 0 },
  panelContent: { paddingHorizontal: space.m, paddingTop: space.m, paddingBottom: space.s },
  tabs: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: space.xs },
  tab: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 2, borderRadius: radius.s },
  tabIcon: {
    width: 56,
    height: 32,
    // Half the height, and always coloured: Android squares a colour added later.
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabSelected: { backgroundColor: DARK.primary },
  tabText: { color: DARK.textMuted, fontSize: 12, lineHeight: 16 },
  tabTextSelected: { color: DARK.text, fontWeight: '700' },
  side: {
    width: 360,
    backgroundColor: DARK.surface,
    borderLeftWidth: 1,
    borderLeftColor: DARK.border,
    gap: space.s,
  },
  sideHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: space.l,
    paddingRight: space.s,
  },
  toolbar: { flexDirection: 'row', gap: space.xs, paddingHorizontal: space.m },
  sideContent: { padding: space.l },
  shortcuts: { color: DARK.textMuted, paddingHorizontal: space.l, fontSize: 12, lineHeight: 17 },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: space.s,
    paddingHorizontal: space.l,
    paddingTop: space.s,
    borderTopWidth: 1,
    borderTopColor: DARK.border,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.m,
    padding: space.xl,
    backgroundColor: 'rgba(0,0,0,0.66)',
  },
  dialog: {
    width: '100%',
    maxWidth: 380,
    padding: space.l,
    gap: space.m,
    borderRadius: radius.l,
    backgroundColor: DARK.surface,
  },
  dialogButtons: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.s, flexWrap: 'wrap' },
});
