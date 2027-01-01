import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Icon } from '@/components/icon';
import { Card } from '@/components/page';
import { StateView } from '@/components/state-view';
import type { RemoteApi } from '@/data/remote/api';
import { profilePictureUrl, rankKey, searchUsers, type FoundUser } from '@/data/remote/profile';
import { useAsync, useDebounced } from '@/data/use-async';
import { TextField } from '@/features/auth/text-field';
import { SignedInPage } from '@/features/profile/signed-in-page';
import { Thumbnail } from '@/features/profile/thumbnail';
import { useSession } from '@/state/session';
import { space, TOUCH_TARGET, useTheme } from '@/theme';

export default function SearchUsersScreen() {
  const { t } = useTranslation();
  return (
    <SignedInPage title={t('profile.tabs.search_users.title')}>
      {(api) => <Search api={api} />}
    </SignedInPage>
  );
}

function Search({ api }: { api: RemoteApi }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const search = useDebounced(query.trim(), 500);
  const results = useAsync(search.length < 3 ? null : `users:${search}`, () =>
    searchUsers(api, search),
  );

  return (
    <>
      <TextField
        label={t('profile.search_by_username')}
        value={query}
        onChangeText={setQuery}
        autoFocus
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
      />
      {results.status === 'loading' && <StateView loading title={t('app.list.searchingTitle')} />}
      {results.status === 'error' && (
        <StateView
          title={t('default_notifications.error')}
          message={results.message}
          action={{ label: t('default.retry'), onPress: results.retry }}
        />
      )}
      {results.status === 'ready' && (
        <Card>
          {results.data.length === 0 ? (
            <AppText muted>{t('profile.errors.not_found_or_no_access_subtitle_multiple')}</AppText>
          ) : (
            results.data.map((user) => <UserRow key={user.id} api={api} user={user} />)
          )}
        </Card>
      )}
    </>
  );
}

function UserRow({ api, user }: { api: RemoteApi; user: FoundUser }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { username } = useSession();
  const rank = rankKey(user.rank);

  const open = () => {
    if (user.username === username) router.push('/profile');
    else {
      router.push({
        pathname: '/profile/user/[userId]',
        params: { userId: String(user.id), username: user.username },
      });
    }
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={user.username}
      onPress={open}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}>
      <Thumbnail
        uri={user.picture ? profilePictureUrl(api, user.picture) : undefined}
        size={TOUCH_TARGET}
        round
        fallback="account"
      />
      <View style={styles.text}>
        <AppText>{user.username}</AppText>
        {rank && (
          <AppText variant="small" style={{ color: theme.accent }}>
            {t(rank)}
          </AppText>
        )}
      </View>
      <Icon name="chevron" color={theme.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  text: { flex: 1 },
});
