import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { StateView } from '@/components/state-view';

export default function NotFoundScreen() {
  const { t } = useTranslation();
  return (
    <StateView
      title={t('app.notFound.title')}
      action={{ label: t('app.notFound.back'), onPress: () => router.replace('/') }}
    />
  );
}
