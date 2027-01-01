import type { ImagePickerAsset } from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/page';
import { StateView } from '@/components/state-view';
import { Tappable } from '@/components/tappable';
import type { RemoteApi } from '@/data/remote/api';
import {
  fetchUserData,
  fetchUserStats,
  profilePictureUrl,
  rankKey,
  removeProfilePicture,
  uploadProfilePicture,
  type UserData,
} from '@/data/remote/profile';
import { useAsync } from '@/data/use-async';
import { Notice } from '@/features/auth/text-field';
import { PhotoEditor } from '@/features/photos/editor';
import { usePhotoViewer } from '@/features/photos/viewer';
import { useSession } from '@/state/session';
import { radius, space, useTheme, WIDE_BREAKPOINT } from '@/theme';

import { pickProfilePicture, profilePicturePart } from './pick-picture';
import { profileChanged, useProfileRevision } from './revision';
import { Thumbnail } from './thumbnail';

const LOCATION_LISTS = ['uploaded', 'viewed', 'visited'] as const;

/** The signed-in user's profile, or with `userId` another user's public one. */
export function ProfileView({ api, userId }: { api: RemoteApi; userId?: number }) {
  const { t } = useTranslation();
  const { signOut } = useSession();
  const wide = useWindowDimensions().width >= WIDE_BREAKPOINT;
  const revision = useProfileRevision();
  const key = `${userId ?? 'me'}:${revision}`;
  const user = useAsync(`user:${key}`, () => fetchUserData(api, userId));
  const stats = useAsync(`user-stats:${key}`, () => fetchUserStats(api, userId));
  const own = userId === undefined;

  if (user.status === 'error') {
    return (
      <StateView
        title={t('profile.errors.not_found_or_no_access')}
        message={own ? user.message : t('profile.errors.not_found_or_no_access_subtitle')}
        action={{ label: t('default.retry'), onPress: user.retry }}
      />
    );
  }
  if (user.status !== 'ready') return <StateView loading title={t('app.profile.loading')} />;
  const data = user.data;

  const count = (list: 'photos' | (typeof LOCATION_LISTS)[number]) =>
    stats.status === 'ready' ? stats.data[list].length : undefined;
  const params: { userId?: string } = own ? {} : { userId: String(userId) };

  return (
    <>
      {!own && <AppText muted>{t('profile.disclaimer', { username: data.username })}</AppText>}
      <View style={[styles.columns, wide && styles.wide]}>
        <View style={[styles.column, wide && styles.side]}>
          <Identity api={api} user={data} own={own} />
          <Card>
            {own && (
              <Button
                label={t('app.profile.edit')}
                icon="edit"
                pill
                onPress={() => router.push('/profile/edit')}
              />
            )}
            <Button
              label={t('profile.tabs.search_users.title')}
              icon="search"
              pill
              onPress={() => router.push('/profile/search')}
            />
            {own && (
              <Button
                label={t('settings.tabs.profile.title')}
                icon="settings"
                pill
                onPress={() => router.push('/settings')}
              />
            )}
            <Button
              label={t('app.common.refresh')}
              icon="refresh"
              pill
              onPress={() => {
                user.retry();
                stats.retry();
              }}
            />
            {own && <Button label={t('app.common.signOut')} pill onPress={signOut} />}
          </Card>
        </View>

        <View style={[styles.column, wide && styles.main]}>
          <Card>
            <View style={styles.stats}>
              <Stat
                label={t('profile.stats.pictures_uploaded.title')}
                value={count('photos')}
                onPress={() => router.push({ pathname: '/profile/photos', params })}
              />
              {LOCATION_LISTS.map((kind) => (
                <Stat
                  key={kind}
                  label={t(`profile.stats.locations_${kind}.title`)}
                  value={count(kind)}
                  onPress={() =>
                    router.push({
                      pathname: '/profile/places/[kind]',
                      params: { kind, ...params },
                    })
                  }
                />
              ))}
            </View>
            {stats.status === 'error' && (
              <>
                <Notice message={stats.message} />
                <Button label={t('default.retry')} pill onPress={stats.retry} />
              </>
            )}
          </Card>

          <Card>
            <Detail label={t('profile.user_details.firstname')} value={data.firstname} />
            <Detail label={t('profile.user_details.lastname')} value={data.lastname} />
          </Card>

          {own && !data.isPublic && (
            <Card>
              <AppText variant="heading">{t('profile.new_profile_visible.title')}</AppText>
              <Button
                label={t('settings.tabs.profile.title')}
                variant="primary"
                pill
                onPress={() => router.push('/settings')}
              />
            </Card>
          )}
        </View>
      </View>
    </>
  );
}

function Identity({ api, user, own }: { api: RemoteApi; user: UserData; own: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const revision = useProfileRevision();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [chosen, setChosen] = useState<ImagePickerAsset | null>(null);
  const [show, viewer] = usePhotoViewer();
  const rank = rankKey(user.rank);
  // The revision in the address makes a replaced picture load again.
  const picture = user.picture
    ? `${profilePictureUrl(api, user.picture)}?v=${revision}`
    : undefined;
  const avatar = <Thumbnail uri={picture} size={128} round fallback="account" />;

  async function change(action: () => Promise<boolean>, failed: string) {
    setBusy(true);
    setFailure(null);
    setConfirming(false);
    try {
      if (await action()) profileChanged();
    } catch {
      setFailure(failed);
    } finally {
      setBusy(false);
    }
  }

  // The picture is picked, cropped round in the editor, then uploaded.
  const choose = async () => {
    setFailure(null);
    try {
      setChosen(await pickProfilePicture());
    } catch {
      setFailure(t('app.upload.libraryFailed'));
    }
  };

  const upload = (asset: ImagePickerAsset) =>
    change(async () => {
      await uploadProfilePicture(api, await profilePicturePart(asset));
      return true;
    }, t('uploader.errors.picture_save_failed'));

  const remove = () =>
    change(async () => {
      await removeProfilePicture(api, user.picture);
      return true;
    }, t('uploader.errors.picture_delete_failed'));

  return (
    <Card style={styles.identity}>
      {picture ? (
        <Tappable
          accessibilityRole="button"
          accessibilityLabel={t('app.viewer.open')}
          onPress={() => show([{ key: picture, uri: picture, caption: user.username }])}
          style={styles.avatar}>
          {avatar}
        </Tappable>
      ) : (
        avatar
      )}
      {viewer}
      {chosen && (
        <PhotoEditor
          asset={chosen}
          options={{ round: true, maxLongEdge: 1500 }}
          onCancel={() => setChosen(null)}
          onApply={(asset) => {
            setChosen(null);
            upload(asset);
          }}
        />
      )}
      <AppText variant="heading">{user.username}</AppText>
      {user.isPublic && (
        <AppText variant="small" muted>
          ({t('profile.new_profile_visible.public')})
        </AppText>
      )}
      {rank && (
        <AppText variant="small" style={{ color: theme.accent }}>
          {t(rank)} {t('chat.app_ranks.long')}
        </AppText>
      )}
      {user.email !== '' && (
        <AppText variant="small" muted selectable>
          {user.email}
        </AppText>
      )}
      {failure && <Notice message={failure} />}
      {own &&
        (confirming ? (
          <>
            <AppText>{t('default.confirm_text')}</AppText>
            <View style={styles.row}>
              <Button label={t('default.cancel')} pill onPress={() => setConfirming(false)} />
              <Button
                label={t('profile.profile_picture.remove')}
                variant="primary"
                pill
                onPress={remove}
              />
            </View>
          </>
        ) : (
          <View style={styles.row}>
            <Button
              label={busy ? '…' : t('profile.profile_picture.new')}
              icon="photo"
              pill
              disabled={busy}
              onPress={choose}
            />
            {user.picture !== '' && (
              <Button
                label={t('profile.profile_picture.remove')}
                pill
                disabled={busy}
                onPress={() => setConfirming(true)}
              />
            )}
          </View>
        ))}
    </Card>
  );
}

function Stat({ label, value, onPress }: { label: string; value?: number; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value ?? '-'}`}
      disabled={!value}
      onPress={onPress}
      style={({ pressed }) => [
        styles.stat,
        { backgroundColor: theme.surfaceMuted, opacity: pressed ? 0.7 : 1 },
      ]}>
      <AppText style={[styles.value, { color: value ? theme.accent : theme.textMuted }]}>
        {value ?? '-'}
      </AppText>
      <AppText variant="small" muted>
        {label}
      </AppText>
    </Pressable>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detail}>
      <AppText muted>{label}</AppText>
      <AppText style={styles.detailValue}>{value || '-'}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  columns: { gap: space.l },
  wide: { flexDirection: 'row', alignItems: 'flex-start' },
  column: { gap: space.l },
  side: { width: 320 },
  main: { flex: 1 },
  identity: { alignItems: 'center' },
  avatar: { borderRadius: 64 },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.s },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  stat: { flexGrow: 1, flexBasis: 140, padding: space.m, borderRadius: radius.m },
  value: { fontSize: 28, lineHeight: 34, fontWeight: '800' },
  detail: { flexDirection: 'row', justifyContent: 'space-between', gap: space.m },
  detailValue: { flexShrink: 1, fontWeight: '600', textAlign: 'right' },
});
