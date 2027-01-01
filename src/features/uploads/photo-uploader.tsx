import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Platform, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition, ZoomIn } from 'react-native-reanimated';

import { AppText } from '@/components/app-text';
import { Banner } from '@/components/banner';
import { Button } from '@/components/button';
import { Icon, type IconName } from '@/components/icon';
import { Card } from '@/components/page';
import { Tappable } from '@/components/tappable';
import type { RemoteApi } from '@/data/remote/api';
import { deletePhoto, savePhotos, uploadPhoto } from '@/data/remote/contributions';
import { PhotoEditor } from '@/features/photos/editor';
import type { EditableAsset } from '@/features/photos/types';
import { PhotoViewer } from '@/features/photos/viewer';
import { tick } from '@/services/haptics';
import { guardLeaving } from '@/state/leave-guard';
import { radius, space, useTheme } from '@/theme';

import { toPhotoPart, UPLOAD_MAX_WIDTH } from './photo-part';
import type { UploadItem } from './types';
import { useFileDrop } from './use-file-drop';

const GAP = space.s;
const reason = (error: unknown) => (error instanceof Error ? error.message : '');

/**
 * Choose, edit and submit photos for one place. They stay on the device until
 * "Submit", which uploads them to temporary storage and publishes them together.
 */
export function PhotoUploader({
  api,
  locationId,
  placeName,
}: {
  api: RemoteApi;
  locationId: number;
  placeName?: string;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [items, setItems] = useState<UploadItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<number | null>(null);
  const [openKey, setOpenKey] = useState<number | null>(null);
  const [editKey, setEditKey] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const uploadId = useRef<number | null>(null);
  const nextKey = useRef(0);
  const removed = useRef(new Set<number>());
  /** Uploads run one at a time, which keeps memory and mobile bandwidth modest. */
  const queue = useRef(Promise.resolve());
  const card = useRef<React.ComponentRef<typeof View>>(null);
  const left = useRef(false);
  useEffect(() => {
    left.current = false;
    // Photos still waiting are not sent once the page has been left.
    return () => {
      left.current = true;
    };
  }, []);

  const update = (key: number, change: Partial<UploadItem>) =>
    setItems((current) => current.map((i) => (i.key === key ? { ...i, ...change } : i)));
  const remove = (key: number) => {
    removed.current.add(key);
    setItems((current) => current.filter((i) => i.key !== key));
  };

  /** Resolves to the temporary address of the photo, or null if it did not arrive. */
  const upload = (item: UploadItem): Promise<string | null> => {
    update(item.key, { status: 'queued', error: undefined });
    // The server groups the photos of one submission by this id.
    const batch = (uploadId.current ??= Date.now());
    const done = queue.current.then(async () => {
      if (left.current || removed.current.has(item.key)) return null;
      update(item.key, { status: 'uploading' });
      try {
        const part = await toPhotoPart(item.asset);
        const url = await uploadPhoto(api, { ...part, locationId, uploadId: batch });
        update(item.key, { status: 'uploaded', url });
        return url;
      } catch (error) {
        update(item.key, { status: 'failed', error: reason(error) });
        return null;
      }
    });
    queue.current = done.then(() => undefined);
    return done;
  };

  const add = (assets: ImagePicker.ImagePickerAsset[]) => {
    setMessage(null);
    setSubmitted(null);
    const added = assets.map(
      (asset): UploadItem => ({ key: nextKey.current++, asset, status: 'staged' }),
    );
    setItems((current) => [...current, ...added]);
  };
  const dragging = useFileDrop(card, add);

  const pick = async (source: 'library' | 'camera') => {
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 0.7,
      // Delivers HEIC photos as JPEG.
      preferredAssetRepresentationMode:
        ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    };
    try {
      if (source === 'camera' && Platform.OS !== 'web') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setMessage(t('app.upload.cameraOff'));
          return;
        }
      }
      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync(options)
          : await ImagePicker.launchImageLibraryAsync({
              ...options,
              allowsMultipleSelection: true,
            });
      if (!result.canceled) add(result.assets);
    } catch {
      setMessage(t(source === 'camera' ? 'app.upload.cameraFailed' : 'app.upload.libraryFailed'));
    }
  };

  const replace = (key: number, asset: EditableAsset) => {
    const url = items.find((i) => i.key === key)?.url;
    // An older copy already on the server is no longer wanted.
    if (url) deletePhoto(api, url).catch(() => undefined);
    update(key, { asset, status: 'staged', url: undefined, error: undefined });
  };

  const destroy = async ({ key, url }: UploadItem) => {
    // Photos that never reached the server are only removed from this list.
    if (!url) return remove(key);
    update(key, { busy: 'deleting', error: undefined });
    try {
      await deletePhoto(api, url);
      remove(key);
    } catch {
      update(key, { busy: undefined, error: t('uploader.errors.picture_delete_failed') });
      setMessage(t('uploader.errors.picture_delete_failed'));
    }
  };

  const uploaded = items.filter((i) => i.status === 'uploaded');
  const failed = items.filter((i) => i.status === 'failed');
  const pending = items.filter((i) => i.status === 'queued' || i.status === 'uploading');
  const busy = saving || items.some((i) => i.busy);

  const submit = async () => {
    setSaving(true);
    setMessage(null);
    const urls = await Promise.all(items.map((item) => item.url ?? upload(item)));
    if (left.current) return;
    // Failed photos are shown with a retry; nothing is published without them.
    if (urls.every((url) => url !== null)) {
      try {
        await savePhotos(api, locationId, urls);
        setItems([]);
        // The next batch gets its own upload id.
        uploadId.current = null;
        setSubmitted(urls.length);
        tick('success');
      } catch (error) {
        setMessage(`${t('uploader.errors.picture_save_failed')} ${reason(error)}`);
      }
    }
    setSaving(false);
  };

  // Leaving now would silently drop photos that were never submitted.
  const confirmLeave = (proceed: () => void) => {
    const leave = () => {
      setItems([]);
      proceed();
    };
    const title = t('app.upload.leaveTitle');
    const body = t('app.upload.leaveText', { count: items.length });
    if (Platform.OS === 'web') {
      if (window.confirm(`${title}\n${body}`)) leave();
      return;
    }
    Alert.alert(title, body, [
      { text: t('app.upload.stay'), style: 'cancel' },
      { text: t('app.upload.leave'), style: 'destructive', onPress: leave },
    ]);
  };
  // `repeat` lifts the guard; dispatching the action again would be caught once more.
  const disablePrevention = usePreventRemove(items.length > 0, ({ repeat }) =>
    confirmLeave(repeat),
  );
  // The menu opens pages on top, which closing alone does not cover.
  useEffect(() => {
    if (items.length === 0) return;
    return guardLeaving((proceed) =>
      confirmLeave(() => {
        disablePrevention();
        proceed();
      }),
    );
  });

  const columns = width > 720 ? 6 : width > 460 ? 4 : 3;
  const size = width > 0 ? Math.floor((width - GAP * (columns - 1)) / columns) : 0;
  const web = Platform.OS === 'web';
  // A desktop browser would only open the file dialog again for "Take photo".
  const camera = !web || window.matchMedia?.('(pointer: coarse)').matches;

  const viewed = items.findIndex((i) => i.key === openKey);
  const editing = items.find((i) => i.key === editKey);
  const editable = (item: UploadItem) => !saving && !item.busy && item.status !== 'uploading';
  const editor = editing && (
    <PhotoEditor
      asset={editing.asset}
      options={{ maxWidth: UPLOAD_MAX_WIDTH }}
      onCancel={() => setEditKey(null)}
      onApply={(asset) => {
        if (asset !== editing.asset) replace(editing.key, asset);
        setEditKey(null);
      }}
    />
  );

  return (
    <View ref={card}>
      <Card style={dragging && { borderColor: theme.accent, borderWidth: 2 }}>
        <View>
          <AppText variant="heading">{placeName ?? t('uploader.title')}</AppText>
          <AppText variant="small" muted>
            {t('app.upload.intro')}
          </AppText>
        </View>

        {message && <Banner message={message} onDismiss={() => setMessage(null)} />}

        {submitted !== null && items.length === 0 && (
          <Animated.View entering={ZoomIn.duration(220)} style={styles.success}>
            <View style={[styles.successIcon, { backgroundColor: theme.primary }]}>
              <Icon name="check" color={theme.onPrimary} size={30} />
            </View>
            <AppText variant="heading" accessibilityLiveRegion="polite">
              {t('uploader.Foto opgeslagen')}
            </AppText>
            <AppText variant="small" muted style={styles.centered}>
              {t('app.upload.sent', { count: submitted })}
            </AppText>
          </Animated.View>
        )}

        <View style={styles.grid} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
          {items.length === 0 ? (
            <>
              <SourceTile
                icon="addPhoto"
                title={t(web ? 'app.upload.choose' : 'app.upload.gallery')}
                hint={t(web ? 'app.upload.dragHint' : 'app.upload.pickSeveral')}
                onPress={() => pick('library')}
                primary
              />
              {camera && (
                <SourceTile
                  icon="camera"
                  title={t('app.upload.take')}
                  hint={t('app.upload.useCamera')}
                  onPress={() => pick('camera')}
                />
              )}
            </>
          ) : (
            size > 0 && (
              <>
                {items.map((item, index) => (
                  <Animated.View
                    key={item.key}
                    entering={ZoomIn.duration(180)}
                    exiting={FadeOut.duration(150)}
                    layout={LinearTransition.duration(180)}
                    style={{ width: size, height: size }}>
                    <Thumbnail
                      item={item}
                      index={index}
                      size={size}
                      locked={saving}
                      onOpen={() => (item.status === 'failed' ? upload(item) : setOpenKey(item.key))}
                      onEdit={() => setEditKey(item.key)}
                      onRemove={() => destroy(item)}
                    />
                  </Animated.View>
                ))}
                {/* The batch being submitted cannot be changed. */}
                {!saving && (
                  <>
                    <AddTile
                      size={size}
                      icon="addPhoto"
                      label={t('app.upload.add')}
                      onPress={() => pick('library')}
                    />
                    {camera && (
                      <AddTile
                        size={size}
                        icon="camera"
                        label={t('app.upload.take')}
                        onPress={() => pick('camera')}
                      />
                    )}
                  </>
                )}
              </>
            )
          )}
        </View>

        {saving && (
          <Animated.View entering={FadeIn} style={styles.progress}>
            <AppText variant="small" accessibilityLiveRegion="polite">
              {t('uploader.Voortgang', { current: uploaded.length, total: items.length })}
            </AppText>
            <View style={[styles.track, { backgroundColor: theme.surfaceMuted }]}>
              <Animated.View
                layout={LinearTransition}
                style={[
                  styles.done,
                  {
                    backgroundColor: theme.primary,
                    width: `${Math.max(4, (uploaded.length / items.length) * 100)}%`,
                  },
                ]}
              />
            </View>
          </Animated.View>
        )}

        {failed.length > 0 && (
          <Banner
            message={t('app.upload.failed', { count: failed.length })}
            action={{ label: t('app.upload.retryAll'), onPress: () => failed.forEach(upload) }}
          />
        )}

        {items.length > 0 && (
          <Button
            label={
              pending.length > 0
                ? t('app.upload.uploading')
                : saving
                  ? t('app.upload.submitting')
                  : t('app.upload.submit', { count: items.length })
            }
            icon="upload"
            variant="primary"
            pill
            loading={saving}
            disabled={busy || pending.length > 0}
            onPress={submit}
          />
        )}
      </Card>

      {viewed >= 0 ? (
        <PhotoViewer
          photos={items.map((item) => ({
            key: String(item.key),
            uri: item.asset.uri,
            caption: placeName,
            detail: item.asset.edit ? t('app.upload.edited') : undefined,
          }))}
          index={viewed}
          onIndex={(index) => setOpenKey(items[index].key)}
          onClose={() => setOpenKey(null)}
          busy={Boolean(items[viewed].busy) || items[viewed].status === 'uploading'}
          notice={
            items[viewed].error || items[viewed].status === 'failed'
              ? {
                  message: items[viewed].error || t('uploader.errors.picture_not_uploaded'),
                  action:
                    items[viewed].status === 'failed'
                      ? {
                          label: t('uploader.errors.Opnieuw proberen'),
                          onPress: () => upload(items[viewed]),
                        }
                      : undefined,
                }
              : null
          }
          actions={() => [
            {
              icon: 'edit',
              label: t('app.editor.edit'),
              prominent: true,
              disabled: !editable(items[viewed]),
              onPress: () => setEditKey(items[viewed].key),
            },
            {
              icon: 'trash',
              label: t('app.viewer.delete'),
              disabled: !editable(items[viewed]),
              onPress: () => {
                const next = items[viewed + 1] ?? items[viewed - 1];
                setOpenKey(next?.key ?? null);
                destroy(items[viewed]);
              },
            },
          ]}>
          {editor}
        </PhotoViewer>
      ) : (
        editor
      )}
    </View>
  );
}

function SourceTile({
  icon,
  title,
  hint,
  onPress,
  primary,
}: {
  icon: IconName;
  title: string;
  hint: string;
  onPress: () => void;
  primary?: boolean;
}) {
  const theme = useTheme();
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={[
        styles.source,
        {
          borderColor: primary ? theme.primary : theme.border,
          backgroundColor: theme.surfaceMuted,
        },
      ]}>
      <View style={[styles.sourceIcon, { backgroundColor: theme.primary }]}>
        <Icon name={icon} color={theme.onPrimary} size={26} />
      </View>
      <AppText style={styles.sourceTitle}>{title}</AppText>
      <AppText variant="small" muted style={styles.centered}>
        {hint}
      </AppText>
    </Tappable>
  );
}

function AddTile({
  size,
  icon,
  label,
  onPress,
}: {
  size: number;
  icon: IconName;
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.add, { width: size, height: size, borderColor: theme.accent }]}>
      <Icon name={icon} color={theme.accent} size={26} />
      <AppText variant="small" style={[styles.centered, { color: theme.accent }]}>
        {label}
      </AppText>
    </Tappable>
  );
}

function Thumbnail({
  item,
  index,
  size,
  locked,
  onOpen,
  onEdit,
  onRemove,
}: {
  item: UploadItem;
  index: number;
  size: number;
  locked: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const working = item.status === 'queued' || item.status === 'uploading' || Boolean(item.busy);
  const state = item.busy
    ? t(`app.upload.${item.busy}`)
    : item.status === 'failed'
      ? t('uploader.errors.picture_not_uploaded')
      : t(`app.upload.${item.status === 'uploading' ? 'sending' : item.status}`);
  const idle = item.status !== 'uploading' && !item.busy && !locked;
  // Room for the word beside the pencil.
  const wide = size >= 104;

  return (
    <View style={[styles.thumb, { backgroundColor: theme.surfaceMuted }]}>
      <Tappable
        accessibilityRole="button"
        accessibilityLabel={t('app.upload.thumbnail', { number: index + 1, state })}
        disabled={locked}
        onPress={onOpen}
        style={styles.fill}>
        <Image source={item.asset.uri} contentFit="cover" style={styles.fill} />
        {(working || item.status === 'failed') && (
          <View
            style={[
              styles.veil,
              item.status === 'failed' && { backgroundColor: 'rgba(150,20,20,0.66)' },
            ]}>
            {item.status === 'failed' ? (
              <>
                <Icon name="refresh" color="#ffffff" size={26} />
                <AppText variant="small" style={styles.veilText}>
                  {t('uploader.errors.Opnieuw proberen')}
                </AppText>
              </>
            ) : (
              // A waiting photo is dimmed; the spinner marks the one being sent.
              item.status !== 'queued' && <ActivityIndicator color="#ffffff" />
            )}
          </View>
        )}
      </Tappable>
      {item.asset.edit && (
        <View style={[styles.badge, styles.edited, { backgroundColor: theme.location }]}>
          <Icon name="adjust" color={theme.onLocation} size={13} />
        </View>
      )}
      {item.status === 'uploaded' && !item.busy && (
        <Animated.View
          entering={ZoomIn}
          style={[styles.badge, styles.check, { backgroundColor: theme.primary }]}>
          <Icon name="check" color={theme.onPrimary} size={14} />
        </Animated.View>
      )}
      {idle && item.status !== 'failed' && (
        <Tappable
          onDark
          accessibilityRole="button"
          accessibilityLabel={t('app.editor.editPhoto', { number: index + 1 })}
          hitSlop={6}
          onPress={onEdit}
          style={[styles.edit, wide && styles.editWide, { backgroundColor: theme.primary }]}>
          <Icon name="edit" color={theme.onPrimary} size={15} />
          {wide && (
            <AppText variant="small" style={[styles.editText, { color: theme.onPrimary }]}>
              {t('app.editor.edit')}
            </AppText>
          )}
        </Tappable>
      )}
      {idle && (
        <Tappable
          onDark
          accessibilityRole="button"
          accessibilityLabel={t('app.upload.deleteNumber', { number: index + 1 })}
          hitSlop={8}
          onPress={onRemove}
          style={styles.remove}>
          <Icon name="close" color="#ffffff" size={16} />
        </Tappable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  source: {
    flex: 1,
    alignItems: 'center',
    gap: space.xs,
    paddingVertical: space.xl,
    paddingHorizontal: space.s,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: radius.l,
    overflow: 'hidden',
  },
  sourceIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.xs,
  },
  sourceTitle: { fontWeight: '700' },
  centered: { textAlign: 'center' },
  add: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    padding: space.xs,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: radius.m,
    overflow: 'hidden',
  },
  thumb: { flex: 1, borderRadius: radius.m, overflow: 'hidden' },
  fill: { width: '100%', height: '100%' },
  veil: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  veilText: { color: '#ffffff', fontWeight: '700', textAlign: 'center' },
  badge: {
    position: 'absolute',
    left: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    // Presses reach the photo underneath.
    pointerEvents: 'none',
  },
  check: { bottom: 6 },
  edited: { top: 6 },
  edit: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    height: 30,
    minWidth: 30,
    borderRadius: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    overflow: 'hidden',
    boxShadow: '0 1px 6px rgba(0,0,0,0.5)',
  },
  editWide: { paddingHorizontal: space.s },
  editText: { fontWeight: '700' },
  remove: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.62)',
    overflow: 'hidden',
  },
  progress: { gap: space.xs },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  done: { height: 8, borderRadius: 4 },
  success: { alignItems: 'center', gap: space.xs, paddingVertical: space.m },
  successIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.s,
  },
});
