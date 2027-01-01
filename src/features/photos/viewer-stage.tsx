/**
 * The zoomable, swipeable photos of the viewer. Swipe or use arrows between them,
 * pinch, double-tap or scroll to zoom, and drag down to close.
 */
import { Image, useImage } from 'expo-image';
import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ComponentRef,
  type Ref,
} from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import {
  GestureDetector,
  useExclusiveGestures,
  usePanGesture,
  useSimultaneousGestures,
  useTapGesture,
  type GestureTouchEvent,
} from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  ZoomIn,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { AppText } from '@/components/app-text';

import { finePointer } from './pointer';
import type { ViewerPhoto } from './viewer';
import { follow, keepWithin, measure, rest, type Finger, type Grip, type Point } from './zoom';

type Size = { width: number; height: number };

export type StageHandle = { zoomBy: (factor: number) => void; reset: () => void };

const SETTLE = { duration: 220, easing: Easing.out(Easing.cubic) };
const MAX_ZOOM = 5;
/** Larger photos are decoded at this size on devices, which is enough to zoom into. */
const MAX_DECODE = 4096;
/** A finger that moved less than this may still be tapping. */
const SLOP = 10;

/** One touch, from the first finger down until the last one is lifted. */
type Touch = {
  /** Which fingers are down; a change takes a new grip. */
  fingers: string;
  grip: Grip | null;
  start: Point;
  /** Past the slop, or with two fingers. */
  moving: boolean;
  /** Two fingers were used, so lifting one does not swipe or close. */
  multi: boolean;
  /** Swiping between photos, or pulling down to close. */
  axis: 'x' | 'y' | null;
  /** The pager's position when the swipe began. */
  page: number;
  /** The middle of the fingers, relative to the middle of the stage. */
  focus: Point;
  closing: boolean;
};

const IDLE: Touch = {
  fingers: '',
  grip: null,
  start: { x: 0, y: 0 },
  moving: false,
  multi: false,
  axis: null,
  page: 0,
  focus: { x: 0, y: 0 },
  closing: false,
};

/** Keeps browsers from zooming or scrolling the page along with the photo. */
const NO_BROWSER_GESTURES =
  Platform.OS === 'web'
    ? ({ touchAction: 'none', userSelect: 'none' } as unknown as ViewStyle)
    : null;

const clamp = (value: number, min: number, max: number) => {
  'worklet';
  return Math.min(max, Math.max(min, value));
};

/** The size of a photo shown whole inside the stage. */
const contain = (photo: Size, stage: Size): Size => {
  const k = Math.min(stage.width / photo.width, stage.height / photo.height);
  return { width: photo.width * k, height: photo.height * k };
};

/** How far the zoomed photo may be dragged from the middle. */
const bounds = (content: Size, stage: Size, scale: number) => {
  'worklet';
  return {
    x: Math.max(0, (content.width * scale - stage.width) / 2),
    y: Math.max(0, (content.height * scale - stage.height) / 2),
  };
};

export function ViewerStage({
  photos,
  index,
  onIndex,
  onClose,
  onTap,
  dismiss,
  ref,
}: {
  photos: ViewerPhoto[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
  onTap: () => void;
  /** How far the photo is dragged towards closing; fades the backdrop. */
  dismiss: SharedValue<number>;
  ref?: Ref<StageHandle>;
}) {
  const [stage, setStage] = useState<Size>({ width: 0, height: 0 });
  const [loaded, setLoaded] = useState<Record<string, Size>>({});
  const { width } = stage;
  const count = photos.length;

  const position = useSharedValue(0);
  const current = useSharedValue(index);
  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const content = useSharedValue<Size>({ width: 0, height: 0 });
  const touch = useSharedValue<Touch>(IDLE);
  const shownWidth = useRef(0);

  const photo = photos[index];
  const natural = photo ? loaded[photo.uri] : undefined;

  useEffect(() => {
    content.set(natural && width ? contain(natural, stage) : stage);
  }, [content, natural, stage, width]);

  useEffect(() => {
    if (!width) return;
    // Neighbours slide in; anything further, or a new layout, jumps.
    const near = shownWidth.current === width && Math.abs(position.get() / width - index) <= 1.5;
    position.set(near ? withTiming(index * width, SETTLE) : index * width);
    shownWidth.current = width;
    current.set(index);
    scale.set(1);
    x.set(0);
    y.set(0);
    dismiss.set(0);
  }, [index, width, position, current, scale, x, y, dismiss]);

  const maxZoom = natural && width ? clamp(natural.width / contain(natural, stage).width, 4, 10) : MAX_ZOOM;

  /** Zooms keeping the point (relative to the middle) under the same place. */
  const zoomAt = (next: number, point: { x: number; y: number }, animate: boolean) => {
    'worklet';
    const target = clamp(next, 1, maxZoom);
    const ratio = target / scale.get();
    const limit = bounds(content.get(), stage, target);
    const tx = clamp(point.x - (point.x - x.get()) * ratio, -limit.x, limit.x);
    const ty = clamp(point.y - (point.y - y.get()) * ratio, -limit.y, limit.y);
    scale.set(animate ? withTiming(target, SETTLE) : target);
    x.set(animate ? withTiming(tx, SETTLE) : tx);
    y.set(animate ? withTiming(ty, SETTLE) : ty);
  };

  useImperativeHandle(ref, () => ({
    zoomBy: (factor) => zoomAt(scale.get() * factor, { x: 0, y: 0 }, true),
    reset: () => zoomAt(1, { x: 0, y: 0 }, true),
  }));

  /** Moves the photo, or the pager, with the fingers that are down. */
  const track = (fingers: Finger[]) => {
    'worklet';
    if (fingers.length === 0) return;
    const state = touch.get();
    const middle = { x: stage.width / 2, y: stage.height / 2 };
    // No inline callbacks here: the React Compiler moves them out of the worklet, and
    // calling them on the UI thread crashes the app on devices.
    const down: number[] = [];
    for (const finger of fingers) down.push(finger.id);
    const ids = down.sort().join();
    const { centre, spread } = measure(fingers, middle);
    const multi = state.multi || fingers.length > 1;
    if (ids !== state.fingers || !state.moving) {
      const dx = fingers[0].x - state.start.x;
      const dy = fingers[0].y - state.start.y;
      const moving = fingers.length > 1 || state.moving || Math.hypot(dx, dy) > SLOP;
      // A finger joined or left, or the slop is passed: take hold of the photo as it is now.
      if (moving) {
        cancelAnimation(scale);
        cancelAnimation(x);
        cancelAnimation(y);
        if (!multi) cancelAnimation(position);
      }
      // A second finger ends a swipe that had begun.
      if (multi && !state.multi) {
        position.set(withTiming(current.get() * width, SETTLE));
        dismiss.set(withTiming(0, SETTLE));
      }
      touch.set({
        ...state,
        fingers: ids,
        moving,
        multi,
        axis:
          moving && !multi && scale.get() <= 1.01
            ? Math.abs(dx) >= Math.abs(dy)
              ? 'x'
              : 'y'
            : null,
        focus: centre,
        page: position.get(),
        grip: { centre, spread, from: { scale: scale.get(), x: x.get(), y: y.get() } },
      });
      return;
    }
    const grip = state.grip!;
    if (state.axis) {
      if (state.axis === 'x') {
        const end = (count - 1) * width;
        let next = state.page - (centre.x - grip.centre.x);
        // Resists beyond the first and last photo.
        if (next < 0) next *= 0.3;
        else if (next > end) next = end + (next - end) * 0.3;
        position.set(next);
      } else {
        dismiss.set(centre.y - grip.centre.y);
      }
      touch.set({ ...state, focus: centre });
      return;
    }
    const next = follow(grip, fingers, middle, 0.8, maxZoom * 1.2);
    if (fingers.length === 1) {
      const limit = bounds(content.get(), stage, next.scale);
      next.x = keepWithin(next.x, grip.from.x, limit.x);
      next.y = keepWithin(next.y, grip.from.y, limit.y);
    }
    scale.set(next.scale);
    x.set(next.x);
    y.set(next.y);
    touch.set({ ...state, multi, focus: centre });
  };

  const remaining = (event: GestureTouchEvent) => {
    'worklet';
    return event.allTouches.filter(
      (finger) => !event.changedTouches.some((lifted) => lifted.id === finger.id),
    );
  };

  const pan = usePanGesture({
    onTouchesDown: (event) => {
      'worklet';
      // The first finger starts anew.
      if (event.allTouches.length === event.changedTouches.length) {
        const first = event.allTouches[0];
        touch.set({ ...IDLE, start: { x: first.x, y: first.y } });
      }
      track(event.allTouches);
    },
    onTouchesMove: (event) => {
      'worklet';
      track(event.allTouches);
    },
    onTouchesUp: (event) => {
      'worklet';
      track(remaining(event));
    },
    onDeactivate: (event) => {
      'worklet';
      const state = touch.get();
      if (event.canceled || state.multi) return;
      if (state.axis === 'y') {
        if (Math.abs(dismiss.get()) > 120 || Math.abs(event.velocityY) > 1100) {
          touch.set({ ...state, closing: true });
          scheduleOnRN(onClose);
        }
      } else if (state.axis === 'x') {
        const from = current.get();
        const travelled = position.get() - state.page;
        const forward = travelled > width * 0.2 || event.velocityX < -600;
        const backward = travelled < -width * 0.2 || event.velocityX > 600;
        const target = clamp(from + (forward ? 1 : backward ? -1 : 0), 0, count - 1);
        if (target !== from) {
          current.set(target);
          scheduleOnRN(onIndex, target);
        }
      }
    },
    onFinalize: () => {
      'worklet';
      const state = touch.get();
      // Everything comes back into place: the chosen photo, fully in view.
      position.set(withTiming(current.get() * width, SETTLE));
      if (!state.closing) dismiss.set(withTiming(0, SETTLE));
      if (state.moving) {
        const to = rest(
          { scale: scale.get(), x: x.get(), y: y.get() },
          state.focus,
          maxZoom,
          (next) => {
            'worklet';
            return bounds(content.get(), stage, next);
          },
        );
        scale.set(withTiming(to.scale, SETTLE));
        x.set(withTiming(to.x, SETTLE));
        y.set(withTiming(to.y, SETTLE));
      }
      touch.set({ ...state, fingers: '', moving: false, axis: null });
    },
  });

  const tapped = (px: number, py: number) => {
    if (!finePointer()) return onTap();
    // With a mouse, clicking beside the photo closes the viewer.
    const size = content.get();
    const outside =
      Math.abs(px - stage.width / 2 - x.get()) > (size.width * scale.get()) / 2 ||
      Math.abs(py - stage.height / 2 - y.get()) > (size.height * scale.get()) / 2;
    if (outside) onClose();
  };

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    maxDistance: SLOP,
    onDeactivate: (event) => {
      'worklet';
      if (event.canceled || touch.get().multi) return;
      if (scale.get() > 1.01) zoomAt(1, { x: 0, y: 0 }, true);
      else {
        zoomAt(2.5, { x: event.x - stage.width / 2, y: event.y - stage.height / 2 }, true);
      }
    },
  });

  const tap = useTapGesture({
    maxDistance: SLOP,
    onDeactivate: (event) => {
      'worklet';
      if (!event.canceled && !touch.get().multi) scheduleOnRN(tapped, event.x, event.y);
    },
  });

  const taps = useExclusiveGestures(doubleTap, tap);
  const gesture = useSimultaneousGestures(pan, taps);

  // The wheel zooms towards the pointer, as on the map.
  const container = useRef<ComponentRef<typeof View>>(null);
  const wheel = useRef((_event: WheelEvent) => {});
  useEffect(() => {
    wheel.current = (event) => {
      event.preventDefault();
      const box = (container.current as unknown as HTMLElement).getBoundingClientRect();
      const factor = Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0015));
      zoomAt(
        scale.get() * factor,
        {
          x: event.clientX - box.left - stage.width / 2,
          y: event.clientY - box.top - stage.height / 2,
        },
        false,
      );
    };
  });
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = container.current as unknown as HTMLElement;
    const listen = (event: WheelEvent) => wheel.current(event);
    node.addEventListener('wheel', listen, { passive: false });
    return () => node.removeEventListener('wheel', listen);
  }, []);

  const strip = useAnimatedStyle(() => ({ transform: [{ translateX: -position.get() }] }));
  const shown = [index - 1, index, index + 1].filter((i) => i >= 0 && i < count);

  return (
    <GestureDetector gesture={gesture}>
      <View
        ref={container}
        collapsable={false}
        style={[styles.stage, NO_BROWSER_GESTURES]}
        onLayout={(event) =>
          setStage({
            width: event.nativeEvent.layout.width,
            height: event.nativeEvent.layout.height,
          })
        }>
        {width > 0 && (
          // Touches land on the stage itself, which stays put while photos come and go.
          <Animated.View style={[styles.strip, strip]}>
            {shown.map((i) => (
              <Page
                key={photos[i].key}
                photo={photos[i]}
                number={i}
                active={i === index}
                stage={stage}
                natural={loaded[photos[i].uri]}
                onLoad={(size) => setLoaded((all) => ({ ...all, [photos[i].uri]: size }))}
                current={current}
                scale={scale}
                x={x}
                y={y}
                dismiss={dismiss}
              />
            ))}
          </Animated.View>
        )}
      </View>
    </GestureDetector>
  );
}

function Page({
  photo,
  number,
  active,
  stage,
  natural,
  onLoad,
  current,
  scale,
  x,
  y,
  dismiss,
}: {
  photo: ViewerPhoto;
  number: number;
  active: boolean;
  stage: Size;
  natural?: Size;
  onLoad: (size: Size) => void;
  current: SharedValue<number>;
  scale: SharedValue<number>;
  x: SharedValue<number>;
  y: SharedValue<number>;
  dismiss: SharedValue<number>;
}) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const zoomed = useAnimatedStyle(() => {
    const active = current.get() === number;
    const drag = active ? dismiss.get() : 0;
    return {
      transform: [
        { translateX: active ? x.get() : 0 },
        { translateY: active ? y.get() + drag : 0 },
        { scale: active ? scale.get() * (1 - Math.min(0.15, Math.abs(drag) / 1500)) : 1 },
      ],
    };
  });
  // Drawings sit on white paper of their own shape.
  const frame = photo.paper && natural ? contain(natural, stage) : null;

  return (
    <View style={[styles.page, { left: number * stage.width, width: stage.width }]}>
      <Animated.View
        entering={ZoomIn.duration(220).withInitialValues({ transform: [{ scale: 0.92 }] })}
        style={styles.fill}>
        <Animated.View style={[styles.fill, styles.centre, zoomed]}>
          <View style={frame ? [styles.paper, frame] : styles.fill}>
            {/* Decoded at the size it is shown, which keeps swiping smooth. */}
            <Image
              source={photo.uri}
              placeholder={photo.thumbnail}
              placeholderContentFit="contain"
              accessibilityLabel={
                photo.caption ?? t('app.viewer.photo', { number: number + 1 })
              }
              contentFit="contain"
              // A browser would otherwise drag the picture itself, not swipe it.
              draggable={false}
              transition={150}
              onLoad={(event) => onLoad(event.source)}
              onError={() => setFailed(true)}
              style={styles.fill}
            />
            {active && natural && Platform.OS !== 'web' && <Sharp uri={photo.uri} stage={stage} />}
          </View>
        </Animated.View>
      </Animated.View>
      {!natural && !failed && (
        <ActivityIndicator size="large" color="#ffffff" style={styles.spinner} />
      )}
      {failed && (
        <View style={[styles.spinner, styles.failed]}>
          <AppText style={styles.failedText}>{t('app.viewer.failed')}</AppText>
        </View>
      )}
    </View>
  );
}

/** The photo at up to 4096 pixels, so zooming stays sharp without huge bitmaps. */
function Sharp({ uri, stage }: { uri: string; stage: Size }) {
  const image = useImage(uri, {
    maxWidth: MAX_DECODE,
    maxHeight: MAX_DECODE,
    // The smaller copy underneath still shows.
    onError: () => undefined,
  });
  // Sized to the photo itself, so it lies exactly on the copy underneath.
  return (
    image && (
      <View style={[StyleSheet.absoluteFill, styles.centre]}>
        <Image source={image} style={contain(image, stage)} />
      </View>
    )
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, overflow: 'hidden', alignSelf: 'stretch' },
  strip: { position: 'absolute', top: 0, bottom: 0, left: 0, pointerEvents: 'none' },
  page: { position: 'absolute', top: 0, bottom: 0 },
  fill: { width: '100%', height: '100%' },
  centre: { alignItems: 'center', justifyContent: 'center' },
  paper: { backgroundColor: '#ffffff' },
  spinner: { position: 'absolute', alignSelf: 'center', top: '48%' },
  failed: { paddingHorizontal: 24 },
  failedText: { color: '#ffffff', textAlign: 'center' },
});
