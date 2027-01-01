import { router, Stack } from 'expo-router';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/button';
import { Page } from '@/components/page';
import { space, WIDE_BREAKPOINT } from '@/theme';

export default function SupportScreen() {
  const { t } = useTranslation();
  const wide = useWindowDimensions().width >= WIDE_BREAKPOINT;
  const items = [
    { label: t('support.menu_items.faq'), href: '/support/faq' },
    { label: t('support.menu_items.feedback'), href: '/support/feedback' },
    { label: t('support.menu_items.about'), href: '/support/about' },
    { label: t('support.news.title'), href: '/support/news' },
  ] as const;

  return (
    <Page title={t('support.title')}>
      <Stack.Screen options={{ title: t('support.title') }} />
      <View style={[styles.menu, wide && styles.wide]}>
        {items.map(({ label, href }) => (
          <Button
            key={href}
            label={label}
            onPress={() => router.push(href)}
            style={[styles.item, wide && styles.half]}
          />
        ))}
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  menu: { gap: space.m },
  wide: { flexDirection: 'row', flexWrap: 'wrap' },
  item: { minHeight: 72 },
  half: { flexBasis: '45%', flexGrow: 1 },
});
