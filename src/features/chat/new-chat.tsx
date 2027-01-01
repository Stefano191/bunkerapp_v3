/** Start a private chat, a public group or a support chat, with the old app's rules. */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Segments } from '@/components/segments';
import { tick } from '@/services/haptics';
import { radius, space, useTheme, WIDE_BREAKPOINT } from '@/theme';

import { useChat, useChatStore } from './chat-provider';
import { openConversation } from './list-pane';
import { MemberPicker } from './member-picker';
import { cleanName, findPrivateChat, NAME_MAX, NAME_MIN, validName } from './model';
import { closeChat, IconButton } from './parts';
import type { Member } from './protocol';

export type ChatType = 'private' | 'public' | 'support';

export function NewChat({
  type: initialType = 'private',
  invite,
}: {
  type?: ChatType;
  /** Someone a private chat is being started with. */
  invite?: { userId: number; username: string };
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const wide = useWindowDimensions().width >= WIDE_BREAKPOINT;
  const store = useChatStore();
  const connection = useChat((s) => s.connection);
  const groups = useChat((s) => s.groups);
  const [type, setType] = useState<ChatType>(invite ? 'private' : initialType);
  const [name, setName] = useState(() =>
    invite ? cleanName(`${store.me.username} & ${invite.username}`) : '',
  );
  const [description, setDescription] = useState(() => {
    if (!invite) return '';
    const text = cleanName(t('app.chat.private'));
    // Names in other scripts are removed by the old app's character rules.
    return validName(text) ? text : cleanName(`${store.me.username} & ${invite.username}`);
  });
  const [selected, setSelected] = useState<number[]>(invite ? [invite.userId] : []);
  const [people, setPeople] = useState<Member[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [top, setTop] = useState(0);
  const existing = invite && findPrivateChat(groups ?? [], store.me.username, invite.username);
  const online = connection === 'online';
  const inviteId = invite?.userId;
  const inviteName = invite?.username;

  useEffect(() => {
    if (type !== 'private' || people !== null || !online) return;
    let cancelled = false;
    store.candidates().then(
      (list) => {
        if (cancelled) return;
        const others = list.filter((p) => p.userId !== store.me.id);
        // The chosen person may not have written recently.
        if (inviteId && inviteName && !others.some((p) => p.userId === inviteId)) {
          others.push({ userId: inviteId, username: inviteName, rank: 0 });
        }
        setPeople(others);
        setFailed(false);
      },
      () => !cancelled && setFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, [type, people, online, store, inviteId, inviteName, attempt]);

  const valid =
    validName(name) && validName(description) && (type !== 'private' || selected.length > 0);

  const create = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const id = await store.create({
        name,
        description,
        members: type === 'private' ? selected : [],
        isPublic: type === 'public',
        isSupport: type === 'support',
      });
      tick('success');
      openConversation(id, true);
    } catch {
      setBusy(false);
      setFailed(true);
    }
  };

  const back = () => router.dismissTo('/chat');

  const field = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    multiline?: boolean,
  ) => (
    <View style={styles.field}>
      <View style={styles.fieldLabel}>
        <AppText variant="small" style={styles.strong}>
          {label}
        </AppText>
        <AppText variant="small" muted>
          {value.length}/{NAME_MAX}
        </AppText>
      </View>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={(text) => onChange(cleanName(text))}
        maxLength={NAME_MAX}
        multiline={multiline}
        placeholder={type === 'support' && !multiline ? t('app.chat.supportSubject') : label}
        placeholderTextColor={theme.textMuted}
        style={[
          styles.input,
          multiline && styles.multiline,
          { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      />
      {value.length > 0 && !validName(value) && (
        <AppText variant="small" style={{ color: theme.danger }}>
          {t('app.chat.nameHint', { min: NAME_MIN, max: NAME_MAX })}
        </AppText>
      )}
    </View>
  );

  return (
    <View
      style={[styles.fill, { backgroundColor: theme.background }]}
      onLayout={(event) => setTop(wide ? 0 : event.nativeEvent.layout.y)}>
      <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={top} style={styles.fill}>
        <View style={[styles.header, { paddingTop: wide ? space.s : insets.top + space.s }]}>
          {!wide && <IconButton icon="back" label={t('app.common.back')} onPress={back} />}
          <AppText variant="heading" numberOfLines={1} style={styles.title}>
            {type === 'support' ? t('chat.groups.get_help') : t('app.chat.newChat')}
          </AppText>
          {wide && <IconButton icon="close" label={t('app.common.close')} onPress={closeChat} />}
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          {!invite && (
            <Segments
              selected={type}
              onSelect={setType}
              options={[
                { value: 'private', label: t('app.chat.filters.private'), icon: 'lock' },
                { value: 'public', label: t('app.chat.filters.groups'), icon: 'users' },
                { value: 'support', label: t('app.chat.filters.support'), icon: 'lifebuoy' },
              ]}
            />
          )}
          <AppText muted>
            {t(
              type === 'private'
                ? 'app.chat.privateHint'
                : type === 'public'
                  ? 'app.chat.publicHint'
                  : 'app.chat.supportHint',
            )}
          </AppText>

          {existing && (
            <View style={[styles.existing, { backgroundColor: theme.surfaceMuted }]}>
              <AppText style={styles.flex}>{existing.name}</AppText>
              <Button
                variant="primary"
                small
                icon="chat"
                label={t('app.chat.openExisting')}
                onPress={() => openConversation(existing.id, true)}
              />
            </View>
          )}

          {field(t('chat.create_group.steps.0.title'), name, setName)}
          {field(t('chat.create_group.steps.0.description'), description, setDescription, true)}

          {type === 'private' && (
            <View style={styles.field}>
              <AppText variant="heading">{t('chat.create_group.steps.1.title')}</AppText>
              <AppText variant="small" muted>
                {t('chat.create_group.steps.1.subtitle')}
              </AppText>
              {people ? (
                <MemberPicker people={people} selected={selected} onChange={setSelected} />
              ) : failed ? (
                <Button
                  label={t('app.common.retry')}
                  onPress={() => {
                    setFailed(false);
                    setAttempt(attempt + 1);
                  }}
                />
              ) : (
                <ActivityIndicator color={theme.accent} />
              )}
            </View>
          )}
        </ScrollView>

        <View
          style={[
            styles.footer,
            {
              borderTopColor: theme.border,
              paddingBottom: (wide ? 0 : insets.bottom) + space.s,
            },
          ]}>
          {failed && (people !== null || type !== 'private') && (
            <AppText accessibilityRole="alert" variant="small" style={{ color: theme.danger }}>
              {t('chat.errors.Er is een fout opgetreden')}
            </AppText>
          )}
          <View style={styles.footerRow}>
            {type === 'private' && selected.length > 0 && (
              <AppText variant="small" muted style={styles.flex}>
                {t('app.chat.selected', { count: selected.length })}
              </AppText>
            )}
            <Button
              variant="primary"
              icon="check"
              label={t('app.chat.create')}
              disabled={!valid || !online}
              loading={busy}
              onPress={create}
              style={styles.createButton}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  strong: { fontWeight: '700' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    paddingHorizontal: space.s,
    paddingBottom: space.s,
  },
  title: { flex: 1, paddingLeft: space.s },
  content: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    padding: space.l,
    gap: space.l,
  },
  existing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    borderRadius: radius.m,
    padding: space.m,
  },
  field: { gap: space.s },
  fieldLabel: { flexDirection: 'row', justifyContent: 'space-between' },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radius.m,
    paddingHorizontal: space.m,
    fontSize: 16,
  },
  multiline: { minHeight: 72, paddingTop: space.m, textAlignVertical: 'top' },
  footer: {
    borderTopWidth: 1,
    paddingHorizontal: space.l,
    paddingTop: space.s,
    gap: space.xs,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: space.m,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  createButton: { minWidth: 180 },
});
