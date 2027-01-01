/** The one full-screen photo viewer, used wherever a photo can be tapped. */
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, Modal, Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { Icon, type IconName } from '@/components/icon';
import { Tappable } from '@/components/tappable';
import { DARK, radius, space } from '@/theme';

import { useModalKeys } from './use-modal-keys';
import { ViewerStage, type StageHandle } from './viewer-stage';

export type ViewerPhoto = {
  key: string;
  uri: string;
  caption?: string;
  /** Author, date or place, under the caption. */
  detail?: string;
  /** A smaller copy, for the strip and while the photo loads. */
  thumbnail?: string;
  /** A drawing on white paper. */
  paper?: boolean;
};

export type ViewerAction = {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** A labelled button under the photo, rather than an icon at the top. */
  prominent?: boolean;
};

type Props = {
  photos: ViewerPhoto[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
  actions?: (photo: ViewerPhoto, index: number) => ViewerAction[];
  /** Something wrong with the shown photo. */
  notice?: { message: string; action?: { label: string; onPress: () => void } } | null;
  busy?: boolean;
  /** Dialogs opened from the viewer, such as the editor. */
  children?: ReactNode;
};

const THUMB = 58;

export function PhotoViewer({
  photos,
  index,
  onIndex,
  onClose,
  actions,
  notice,
  busy,
  children,
}: Props) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [chrome, setChrome] = useState(true);
  const dismiss = useSharedValue(0);
  const stage = useRef<StageHandle>(null);
  const strip = useRef<FlatList<ViewerPhoto>>(null);
  const photo = photos[index];
  const many = photos.length > 1;

  const go = (next: number) => {
    if (next >= 0 && next < photos.length) onIndex(next);
  };

  useModalKeys((event) => {
    // Browser shortcuts such as zooming the page keep working.
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    if (event.key === 'ArrowLeft') go(index - 1);
    else if (event.key === 'ArrowRight') go(index + 1);
    else if (event.key === '+' || event.key === '=') stage.current?.zoomBy(1.5);
    else if (event.key === '-') stage.current?.zoomBy(1 / 1.5);
    else if (event.key === '0') stage.current?.reset();
    else return false;
    return true;
  });

  useEffect(() => {
    if (many) strip.current?.scrollToIndex({ index, viewPosition: 0.5 });
  }, [index, many]);

  const backdrop = useAnimatedStyle(() => ({
    opacity: 1 - Math.min(0.7, Math.abs(dismiss.get()) / 400),
  }));

  if (!photo) return null;
  const list = actions?.(photo, index) ?? [];
  const icons = list.filter((a) => !a.prominent);
  const prominent = list.filter((a) => a.prominent);
  const hidden = chrome ? null : styles.hidden;

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.root}>
        <StatusBar style="light" />
        <Animated.View style={[styles.backdrop, backdrop]} />
        <View style={[styles.bar, { paddingTop: insets.top + space.s }, hidden]}>
          <Round icon="close" label={t('app.viewer.close')} onPress={onClose} />
          <View style={styles.title}>
            {photo.caption ? (
              <AppText numberOfLines={1} style={styles.caption}>
                {photo.caption}
              </AppText>
            ) : null}
            <AppText variant="small" numberOfLines={2} style={styles.detail}>
              {[many && `${index + 1} / ${photos.length}`, photo.detail]
                .filter(Boolean)
                .join(' · ')}
            </AppText>
          </View>
          {icons.map((action) => (
            <Round key={action.label} {...action} />
          ))}
          {icons.length === 0 && <View style={styles.round} />}
        </View>

        <View style={styles.middle}>
          <ViewerStage
            ref={stage}
            photos={photos}
            index={index}
            onIndex={onIndex}
            onClose={onClose}
            onTap={() => setChrome((shown) => !shown)}
            dismiss={dismiss}
          />
          {busy && <ActivityIndicator size="large" color="#ffffff" style={styles.busy} />}
          {many && index > 0 && (
            <View style={[styles.arrow, styles.left, hidden]}>
              <Round icon="previous" label={t('app.viewer.previous')} onPress={() => go(index - 1)} />
            </View>
          )}
          {many && index < photos.length - 1 && (
            <View style={[styles.arrow, styles.right, hidden]}>
              <Round icon="chevron" label={t('app.viewer.next')} onPress={() => go(index + 1)} />
            </View>
          )}
        </View>

        <View style={[styles.bottom, { paddingBottom: insets.bottom + space.s }, hidden]}>
          {notice && (
            <View style={styles.notice}>
              <AppText accessibilityRole="alert" style={styles.caption}>
                {notice.message}
              </AppText>
              {notice.action && (
                <Pill icon="refresh" {...notice.action} />
              )}
            </View>
          )}
          {prominent.length > 0 && (
            <View style={styles.prominent}>
              {prominent.map((action) => (
                <Pill key={action.label} {...action} />
              ))}
            </View>
          )}
          {many && (
            <FlatList
              ref={strip}
              horizontal
              data={photos}
              keyExtractor={(item) => item.key}
              initialScrollIndex={Math.max(0, index - 2)}
              getItemLayout={(_, i) => ({ length: THUMB + space.s, offset: (THUMB + space.s) * i, index: i })}
              showsHorizontalScrollIndicator={false}
              style={styles.strip}
              contentContainerStyle={styles.stripContent}
              renderItem={({ item, index: i }) => (
                <Tappable
                  onDark
                  accessibilityRole="button"
                  accessibilityLabel={t('app.viewer.show', { number: i + 1 })}
                  accessibilityState={{ selected: i === index }}
                  onPress={() => onIndex(i)}
                  style={[styles.thumb, i === index && styles.current]}>
                  <Image
                    source={item.thumbnail ?? item.uri}
                    contentFit="cover"
                    recyclingKey={item.key}
                    style={styles.fill}
                  />
                </Tappable>
              )}
            />
          )}
        </View>
        {children}
      </GestureHandlerRootView>
    </Modal>
  );
}

const titled = (title: string) => (Platform.OS === 'web' ? ({ title } as object) : null);

function Round({ icon, label, onPress, disabled }: ViewerAction) {
  return (
    <Tappable
      onDark
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[styles.round, styles.shade]}
      {...titled(label)}>
      <Icon name={icon} color="#ffffff" size={22} />
    </Tappable>
  );
}

function Pill({
  icon,
  label,
  onPress,
  disabled,
}: Pick<ViewerAction, 'label' | 'onPress' | 'disabled'> & { icon: IconName }) {
  return (
    <Tappable
      onDark
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={styles.pill}>
      <Icon name={icon} color={DARK.onPrimary} size={18} />
      <AppText variant="small" style={styles.pillText}>
        {label}
      </AppText>
    </Tappable>
  );
}

type Open = { photos: ViewerPhoto[]; index: number };

/** A viewer for one place: `show` opens it; render `viewer` anywhere. */
export function usePhotoViewer(
  actions?: (photo: ViewerPhoto, index: number, close: () => void) => ViewerAction[],
) {
  const [open, setOpen] = useState<Open | null>(null);
  const show = (photos: ViewerPhoto[], index = 0) => {
    if (photos[index]) setOpen({ photos, index });
  };
  const close = () => setOpen(null);
  const viewer = open && (
    <PhotoViewer
      photos={open.photos}
      index={open.index}
      onIndex={(index) => setOpen({ ...open, index })}
      onClose={close}
      actions={actions && ((photo, index) => actions(photo, index, close))}
    />
  );
  return [show, viewer] as const;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#05080a' },
  hidden: { opacity: 0, pointerEvents: 'none' },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    paddingHorizontal: space.m,
    paddingBottom: space.s,
    zIndex: 1,
  },
  title: { flex: 1, alignItems: 'center' },
  caption: { color: '#ffffff', fontWeight: '700', textAlign: 'center' },
  detail: { color: 'rgba(255,255,255,0.72)', textAlign: 'center' },
  round: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  shade: { backgroundColor: 'rgba(40,44,48,0.72)' },
  middle: { flex: 1 },
  busy: { position: 'absolute', alignSelf: 'center', top: '48%' },
  arrow: { position: 'absolute', top: '50%', marginTop: -23 },
  left: { left: space.m },
  right: { right: space.m },
  bottom: { gap: space.s, paddingTop: space.s, zIndex: 1 },
  notice: { alignItems: 'center', gap: space.s, paddingHorizontal: space.l },
  prominent: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: space.s,
    paddingHorizontal: space.m,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    minHeight: 44,
    paddingHorizontal: space.l,
    borderRadius: radius.pill,
    backgroundColor: DARK.primary,
    overflow: 'hidden',
  },
  pillText: { color: DARK.onPrimary, fontWeight: '700' },
  strip: { flexGrow: 0 },
  stripContent: { gap: space.s, paddingHorizontal: space.m, flexGrow: 1, justifyContent: 'center' },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: radius.s,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    opacity: 0.65,
  },
  current: { borderColor: '#ffffff', opacity: 1 },
  fill: { width: '100%', height: '100%' },
});
