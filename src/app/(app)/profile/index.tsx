import { useTranslation } from 'react-i18next';

import { ProfileView } from '@/features/profile/profile-view';
import { SignedInPage } from '@/features/profile/signed-in-page';

export default function ProfileScreen() {
  const { t } = useTranslation();
  return (
    <SignedInPage title={t('profile.title')}>{(api) => <ProfileView api={api} />}</SignedInPage>
  );
}
