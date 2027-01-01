/** Where a message is written or edited, with its pictures. */
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
  type TextInputProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { SheetModal } from '@/components/sheet-modal';
import { Tappable } from '@/components/tappable';
import { PhotoEditor } from '@/features/photos/editor';
import { UPLOAD_MAX_WIDTH } from '@/features/uploads/photo-part';
import { tick } from '@/services/haptics';
import { radius, space, useTheme, WIDE_BREAKPOINT } from '@/theme';

import { useChat, useChatStore } from './chat-provider';
import { MESSAGE_MAX, outgoingText } from './model';
import { finePointer, IconButton, NO_OUTLINE, useEscape } from './parts';
import { MAX_PICTURES, type Attachment } from './store';

const COUNTER_FROM = 800;

export type Editing = { id: number; text: string; hasPictures: boolean };

export function Composer({
  groupId,
  editing,
  onEditingChange,
  onSent,
}: {
  groupId: number;
  editing: Editing | null;
  onEditingChange: (editing: Editing | null) => void;
  onSent: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const store = useChatStore();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const wide = window.width >= WIDE_BREAKPOINT;
  // About nine lines on a phone and twelve on a computer, less on short screens.
  const maxInputHeight = Math.round(
    Math.min(wide ? 280 : 220, Math.max(140, window.height * 0.35)),
  );
  const [boxWidth, setBoxWidth] = useState(0);
  const draft = useChat((s) => s.drafts[groupId]) ?? '';
  const attachments = useChat((s) => s.attachments[groupId]);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [editKey, setEditKey] = useState<number | null>(null);
  const edited = attachments?.find((a) => a.key === editKey);
  const [focused, setFocused] = useState(false);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const fine = finePointer();
  const web = Platform.OS === 'web';
  const keyboard = useKeyboardShown();
  const value = editing ? editing.text : draft;
  const uploading = attachments?.some((a) => a.status === 'uploading') ?? false;
  const ready = attachments?.some((a) => a.status === 'ready') ?? false;
  const canSend = editing
    ? !saving && (outgoingText(value) !== '' || editing.hasPictures)
    : !uploading && (outgoingText(value) !== '' || ready);

  useEscape(editing !== null, () => onEditingChange(null));

  // Typing can start at once on a computer, and when editing anywhere.
  useEffect(() => {
    if (fine || editing?.id !== undefined) input.current?.focus();
  }, [fine, groupId, editing?.id]);

  // Browsers do not grow a textarea by themselves.
  useLayoutEffect(() => {
    if (!web) return;
    const element = input.current as unknown as HTMLTextAreaElement | null;
    if (!element?.style) return;
    element.style.height = '0px';
    element.style.height = `${Math.min(element.scrollHeight, maxInputHeight)}px`;
    element.style.overflowY = element.scrollHeight > maxInputHeight ? 'auto' : 'hidden';
  }, [value, web, maxInputHeight, boxWidth]);

  // Pictures can be pasted from the clipboard.
  useEffect(() => {
    if (!web || editing) return;
    const element = input.current as unknown as HTMLElement | null;
    const paste = (event: ClipboardEvent) => {
      const files = [...(event.clipboardData?.files ?? [])].filter((f) =>
        f.type.startsWith('image/'),
      );
      if (files.length === 0) return;
      event.preventDefault();
      store.attach(
        groupId,
        files.map((file) => ({
          uri: URL.createObjectURL(file),
          file,
          fileName: file.name,
          mimeType: file.type,
          width: 0,
          height: 0,
        })),
      );
    };
    element?.addEventListener?.('paste', paste);
    return () => element?.removeEventListener?.('paste', paste);
  }, [web, editing, store, groupId]);

  const change = (text: string) => {
    setProblem(null);
    if (editing) onEditingChange({ ...editing, text });
    else store.setDraft(groupId, text);
  };

  const submit = async () => {
    if (!canSend) return;
    if (!editing) {
      if (store.send(groupId, value)) {
        tick();
        onSent();
      }
      return;
    }
    setSaving(true);
    setProblem(null);
    try {
      await store.edit(groupId, editing.id, value);
      tick('success');
      onEditingChange(null);
    } catch {
      setProblem(t('chat.errors.Er is een fout opgetreden'));
    }
    setSaving(false);
  };

  const pick = async (source: 'library' | 'camera') => {
    setChoosing(false);
    setProblem(null);
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 0.7,
      // Delivers HEIC photos as JPEG.
      preferredAssetRepresentationMode:
        ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    };
    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) return setProblem(t('app.upload.cameraOff'));
      }
      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync(options)
          : await ImagePicker.launchImageLibraryAsync({
              ...options,
              allowsMultipleSelection: true,
              selectionLimit: MAX_PICTURES - (attachments?.length ?? 0),
            });
      if (!result.canceled) store.attach(groupId, result.assets);
    } catch {
      setProblem(t(source === 'camera' ? 'app.upload.cameraFailed' : 'app.upload.libraryFailed'));
    }
  };

  const onKeyPress: TextInputProps['onKeyPress'] = (event) => {
    if (!fine) return;
    const key = event.nativeEvent as unknown as {
      key: string;
      shiftKey?: boolean;
      isComposing?: boolean;
    };
    if (key.key === 'Enter' && !key.shiftKey && !key.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <View
      style={[
        styles.composer,
        {
          backgroundColor: theme.surface,
          borderTopColor: theme.border,
          paddingBottom: (wide || keyboard ? 0 : insets.bottom) + space.s,
        },
      ]}>
      <View style={styles.inner}>
        {editing && (
          <View style={[styles.editBar, { borderLeftColor: theme.accent }]}>
            <Icon name="edit" color={theme.accent} size={16} />
            <AppText variant="small" style={[styles.flex, styles.strong, { color: theme.accent }]}>
              {t('app.chat.editing')}
            </AppText>
            <IconButton
              icon="close"
              label={t('default.cancel')}
              size={30}
              onPress={() => onEditingChange(null)}
            />
          </View>
        )}
        {!editing && attachments && attachments.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tray}
            keyboardShouldPersistTaps="handled">
            {attachments.map((a, i) => (
              <AttachmentTile
                key={a.key}
                attachment={a}
                number={i + 1}
                onEdit={() => {
                  Keyboard.dismiss();
                  setEditKey(a.key);
                }}
                onRemove={() => store.detach(groupId, a.key)}
                onRetry={() => store.retryUpload(groupId, a.key)}
              />
            ))}
          </ScrollView>
        )}
        {(problem || (!editing && attachments?.some((a) => a.status === 'failed'))) && (
          <AppText accessibilityRole="alert" variant="small" style={{ color: theme.danger }}>
            {problem ?? t('uploader.errors.picture_not_uploaded')}
          </AppText>
        )}
        <View style={styles.row}>
          {!editing && (
            <IconButton
              icon="attach"
              label={t('app.upload.add')}
              size={44}
              color={theme.textMuted}
              disabled={(attachments?.length ?? 0) >= MAX_PICTURES}
              // A browser would only offer the file dialog for the camera too.
              onPress={() => (web ? pick('library') : setChoosing(true))}
            />
          )}
          <View
            onLayout={(event) => setBoxWidth(event.nativeEvent.layout.width)}
            style={[
              styles.box,
              { backgroundColor: theme.surfaceMuted, borderColor: focused ? theme.accent : 'transparent' },
            ]}>
            <TextInput
              ref={input}
              accessibilityLabel={t('chat.input.placeholder')}
              placeholder={t('chat.input.placeholder')}
              placeholderTextColor={theme.textMuted}
              value={value}
              onChangeText={change}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              onKeyPress={web ? onKeyPress : undefined}
              multiline
              // Android would keep a field with a row count at that height.
              rows={web ? 1 : undefined}
              maxLength={MESSAGE_MAX}
              // Enter is handled above, so the keyboard stays open.
              submitBehavior="newline"
              style={[styles.input, NO_OUTLINE, { color: theme.text, maxHeight: maxInputHeight }]}
            />
            {value.length > COUNTER_FROM && (
              <AppText
                accessibilityLiveRegion="polite"
                style={[
                  styles.counter,
                  { color: value.length >= MESSAGE_MAX ? theme.danger : theme.textMuted },
                ]}>
                {value.length}/{MESSAGE_MAX}
              </AppText>
            )}
          </View>
          <Tappable
            accessibilityRole="button"
            accessibilityLabel={editing ? t('default.save') : t('app.chat.send')}
            accessibilityState={{ disabled: !canSend, busy: saving || uploading }}
            disabled={!canSend}
            onDark
            onPress={submit}
            style={[styles.send, { backgroundColor: theme.primary }]}>
            {saving || (!editing && uploading) ? (
              <ActivityIndicator size="small" color={theme.onPrimary} />
            ) : (
              <Icon name={editing ? 'check' : 'send'} color={theme.onPrimary} size={20} />
            )}
          </Tappable>
        </View>
      </View>

      {edited && (
        <PhotoEditor
          asset={edited.asset}
          options={{ maxWidth: UPLOAD_MAX_WIDTH }}
          onCancel={() => setEditKey(null)}
          onApply={(asset) => {
            if (asset !== edited.asset) store.replace(groupId, edited.key, asset);
            setEditKey(null);
          }}
        />
      )}
      <SheetModal
        visible={choosing}
        title={t('app.upload.add')}
        onClose={() => setChoosing(false)}>
        <Button icon="camera" label={t('app.upload.take')} onPress={() => pick('camera')} />
        <Button icon="photo" label={t('app.upload.choose')} onPress={() => pick('library')} />
      </SheetModal>
    </View>
  );
}

function AttachmentTile({
  attachment,
  number,
  onEdit,
  onRemove,
  onRetry,
}: {
  attachment: Attachment;
  number: number;
  onEdit: () => void;
  onRemove: () => void;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { status, asset } = attachment;
  return (
    <View style={styles.tile}>
      <Tappable
        accessibilityRole="button"
        accessibilityLabel={t('app.editor.editPhoto', { number })}
        onPress={onEdit}>
        <Image source={{ uri: asset.uri }} style={styles.thumb} contentFit="cover" />
      </Tappable>
      {status !== 'ready' && (
        <View style={styles.cover}>
          {status === 'uploading' ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <Tappable
              accessibilityRole="button"
              accessibilityLabel={t('uploader.errors.Opnieuw proberen')}
              onDark
              onPress={onRetry}
              style={styles.retry}>
              <Icon name="refresh" color="#ffffff" size={22} />
            </Tappable>
          )}
        </View>
      )}
      <View aria-hidden style={[styles.pencil, { backgroundColor: theme.primary }]}>
        <Icon name="edit" color={theme.onPrimary} size={13} />
      </View>
      <Tappable
        accessibilityRole="button"
        accessibilityLabel={t('app.upload.deleteNumber', { number })}
        hitSlop={8}
        onPress={onRemove}
        style={[styles.remove, { backgroundColor: theme.text }]}>
        <Icon name="close" color={theme.background} size={13} />
      </Tappable>
    </View>
  );
}

function useKeyboardShown() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setShown(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setShown(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return shown;
}

const styles = StyleSheet.create({
  composer: { borderTopWidth: 1, paddingHorizontal: space.s, paddingTop: space.s },
  inner: { width: '100%', maxWidth: 796, alignSelf: 'center', gap: space.s },
  flex: { flex: 1 },
  strong: { fontWeight: '700' },
  editBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    borderLeftWidth: 3,
    paddingLeft: space.s,
    marginLeft: space.xs,
  },
  tray: { gap: space.s, paddingTop: space.xs, paddingHorizontal: space.xs },
  tile: { width: 72, height: 72 },
  thumb: { width: 72, height: 72, borderRadius: radius.s },
  cover: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: radius.s,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    // Taps beside the retry button still edit the picture.
    pointerEvents: 'box-none',
  },
  retry: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  pencil: {
    position: 'absolute',
    right: 3,
    bottom: 3,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    pointerEvents: 'none',
  },
  remove: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: space.xs },
  box: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: space.l,
    justifyContent: 'center',
  },
  input: {
    fontSize: 16,
    lineHeight: 22,
    paddingVertical: Platform.OS === 'android' ? 7 : 10,
    textAlignVertical: 'center',
  },
  counter: { fontSize: 11, lineHeight: 14, textAlign: 'right', paddingBottom: 4 },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
