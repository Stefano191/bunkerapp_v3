import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { StateView } from '@/components/state-view';
import { ProfileView } from '@/features/profile/profile-view';
import { parseUserId, SignedInPage } from '@/features/profile/signed-in-page';

export default function PublicProfileScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ userId: string; username?: string }>();
  const userId = parseUserId(params.userId);
  const title = t('profile.other_user_title', { username: params.username ?? '' });
  return (
    <SignedInPage title={title}>
      {(api) =>
        userId ? (
          <ProfileView key={userId} api={api} userId={userId} />
        ) : (
          <StateView title={t('profile.errors.not_found_or_no_access')} />
        )
      }
    </SignedInPage>
  );
}
