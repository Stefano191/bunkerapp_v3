import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/app-text';
import { Page } from '@/components/page';
import { Accordion } from '@/features/support/accordion';

const QUESTIONS = [
  'legenda',
  'free_pc_app',
  'install_pc_app',
  'available_on_mac',
  'upload_location',
  'edit_location',
  'upload_pictures',
  'how_to_use_map_filters',
  'how_to_use_gps',
  'how_to_use_navigation',
  'app_not_working',
  'is_the_app_offline',
  'search_users',
  'not_in_list',
] as const;

/** Entirely translation-based, so it is readable without signing in. */
export default function FaqScreen() {
  const { t } = useTranslation();
  return (
    <Page title={t('app.support.faq')}>
      <Stack.Screen options={{ title: t('app.support.faq') }} />
      <AppText muted>{t('support.faq.Welkom bij de FAQ')}</AppText>
      {QUESTIONS.map((question) => (
        <Accordion key={question} title={t(`support.faq.items.${question}.title`)}>
          <AppText selectable>{t(`support.faq.items.${question}.explanation`)}</AppText>
        </Accordion>
      ))}
    </Page>
  );
}
