import { Stack } from 'expo-router';
import { useState } from 'react';
import { Linking } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/app-text';
import { Banner } from '@/components/banner';
import { Button } from '@/components/button';
import { Card, Page } from '@/components/page';

const EMAIL = 'contact@historicalwartracker.nl';
const PHONE = '+31620931391';

export default function FeedbackScreen() {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const title = t('support.menu_items.feedback');
  const contacts = [
    { label: t('app.support.email', { email: EMAIL }), url: `mailto:${EMAIL}` },
    { label: 'WhatsApp', url: `https://wa.me/${PHONE.slice(1)}` },
    { label: t('app.support.call', { phone: PHONE }), url: `tel:${PHONE}` },
  ];

  return (
    <Page title={title}>
      <Stack.Screen options={{ title }} />
      {failed && (
        <Banner message={t('app.support.noApp')} onDismiss={() => setFailed(false)} />
      )}
      <Card>
        <AppText selectable>{t('support.feedback.Welkom bij de feedback')}</AppText>
        {contacts.map(({ label, url }) => (
          <Button
            key={url}
            label={label}
            onPress={() => Linking.openURL(url).catch(() => setFailed(true))}
          />
        ))}
      </Card>
    </Page>
  );
}
