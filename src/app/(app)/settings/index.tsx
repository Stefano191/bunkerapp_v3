import { Stack } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Banner } from '@/components/banner';
import { Button } from '@/components/button';
import { Card, Page } from '@/components/page';
import type { ServerToggle } from '@/data/remote/profile';
import { profileChanged } from '@/features/profile/revision';
import { ToggleRow } from '@/features/settings/toggle-row';
import { useAccountSettings } from '@/features/settings/use-account-settings';
import { LANGUAGES, setLanguage, type LanguageCode } from '@/i18n';
import { LANGUAGE_NAMES } from '@/i18n/names';
import { SizeControls } from '@/features/map/size-controls';
import { useSession } from '@/state/session';
import { MAP_STYLES, useSettings, type MapStyleName, type Settings } from '@/state/settings';
import { space, WIDE_BREAKPOINT } from '@/theme';

const MAP_STYLE_KEYS = {
  'satellite-google': 'satellite',
  'satellite-mapbox': 'satellite_mapbox',
  'day-navigation': 'day_navigation',
  'night-navigation': 'night_navigation',
} as const satisfies Record<MapStyleName, string>;

const MAP_TOGGLES = [
  ['showFlags', 'map_show_flags', 'settings.tabs.map.items.map_show_flags'],
  ['showPhotos', 'map_show_rounded_images', 'settings.tabs.map.items.map_show_rounded_images'],
  ['showAreaLabels', 'map_show_menus', 'settings.tabs.map.items.map_show_menus'],
] as const;

const PROFILE_TOGGLES: { name: ServerToggle; key: string; description?: string }[] = [
  { name: 'profile_visible', key: 'show_profile', description: 'show_profile_subtitle' },
  { name: 'show_full_name', key: 'show_full_name' },
  { name: 'profilepicture_visible', key: 'show_profile_picture' },
  { name: 'profile_uploaded_pictures_visible', key: 'show_profile_uploaded_pictures' },
  { name: 'profile_uploaded_locations_visible', key: 'show_profile_uploaded_locations' },
  {
    name: 'profile_viewed_locations_visible',
    key: 'show_profile_viewed_locations',
    description: 'show_profile_viewed_locations_subtitle',
  },
  {
    name: 'profile_visited_locations_visible',
    key: 'show_profile_visited_locations',
    description: 'show_profile_visited_locations_subtitle',
  },
];

const NOTIFICATION_TOGGLES = [
  'receive_contribution_emails',
  'receive_uploaded_location_emails',
  'receive_uploaded_pictures_emails',
  'receive_news_emails',
  'receive_news_notifications',
] as const satisfies ServerToggle[];

export default function SettingsScreen() {
  const { t, i18n } = useTranslation();
  const { api } = useSession();
  const { settings, update } = useSettings();
  const account = useAccountSettings(api);
  const wide = useWindowDimensions().width >= WIDE_BREAKPOINT;
  const [pending, setPending] = useState<ServerToggle[]>([]);
  const title = t('app.common.settings');
  const column = wide ? styles.column : undefined;
  // Waiting avoids the account values replacing a choice made a moment earlier.
  const waiting = account.loading;

  const setTheme = (theme: Settings['theme']) => {
    update({ theme });
    account.change((sync) => sync.setTheme(theme));
  };

  const chooseLanguage = (code: LanguageCode) => {
    setLanguage(code).catch(() => undefined);
    account.change((sync) => sync.setLanguage(code));
  };

  const setServer = async (name: ServerToggle, on: boolean) => {
    setPending((names) => [...names, name]);
    await account.change((sync) => sync.set(name, on));
    setPending((names) => names.filter((n) => n !== name));
    // Visibility changes show on the profile.
    if (name.startsWith('profile') || name === 'show_full_name') profileChanged();
  };

  const serverToggle = (name: ServerToggle, label: string, description?: string): ReactNode =>
    account.server && (
      <ToggleRow
        key={name}
        label={label}
        description={description}
        value={account.server[name] === 1}
        disabled={pending.includes(name)}
        onChange={(on) => setServer(name, on)}
      />
    );

  return (
    <Page title={title}>
      <Stack.Screen options={{ title }} />
      {account.loadError && (
        <Banner
          message={t('app.settings.accountUnavailable', { error: account.loadError })}
          action={{ label: t('default.retry'), onPress: account.retry }}
        />
      )}
      {account.failed && <Banner message={t('default_notifications.error')} />}

      <View style={[styles.columns, wide && styles.wide]}>
        <View style={[styles.stack, column]}>
          <Card>
            <AppText variant="heading">{t('settings.tabs.theme.title')}</AppText>
            <View style={styles.choices}>
              {(
                [
                  ['auto', t('settings.tabs.theme.items.auto_theme')],
                  ['light', t('app.settings.light')],
                  ['dark', t('settings.tabs.theme.items.dark_mode')],
                ] as const
              ).map(([theme, label]) => (
                <Button
                  key={theme}
                  label={label}
                  pill
                  selected={settings.theme === theme}
                  disabled={waiting}
                  onPress={() => setTheme(theme)}
                />
              ))}
            </View>
          </Card>

          <Card>
            <AppText variant="heading">{t('settings.tabs.map.title')}</AppText>
            <View style={styles.choices}>
              {MAP_STYLES.map((style) => (
                <Button
                  key={style}
                  label={t(`map_styles_popup.items.${MAP_STYLE_KEYS[style]}`)}
                  pill
                  selected={settings.mapStyle === style}
                  onPress={() => update({ mapStyle: style })}
                />
              ))}
            </View>
            {MAP_TOGGLES.map(([local, remote, key]) => (
              <ToggleRow
                key={local}
                label={t(key)}
                value={settings[local]}
                disabled={waiting}
                onChange={(on) => {
                  update({ [local]: on });
                  account.change((sync) => sync.set(remote, on));
                }}
              />
            ))}
            <SizeControls />
          </Card>

          <Card>
            <AppText variant="heading">{t('settings.tabs.audio.title')}</AppText>
            <ToggleRow
              label={t('settings.tabs.audio.items.app_speech')}
              value={settings.speakNames}
              disabled={waiting}
              onChange={(on) => {
                update({ speakNames: on });
                account.change((sync) => sync.set('app_speech', on));
              }}
            />
          </Card>

          <Card>
            <AppText variant="heading">{t('settings.tabs.language.title')}</AppText>
            <View style={styles.choices}>
              {LANGUAGES.map((code) => (
                <Button
                  key={code}
                  label={LANGUAGE_NAMES[code]}
                  pill
                  selected={i18n.language === code}
                  disabled={waiting}
                  onPress={() => chooseLanguage(code)}
                />
              ))}
            </View>
          </Card>
        </View>

        <View style={[styles.stack, column]}>
          {account.loading && <AppText muted>{t('app.settings.loadingAccount')}</AppText>}
          {account.server && (
            <>
              <Card>
                <AppText variant="heading">{t('settings.tabs.profile.title')}</AppText>
                {PROFILE_TOGGLES.map(({ name, key, description }) =>
                  serverToggle(
                    name,
                    t(`settings.tabs.profile.items.${key}`),
                    description && t(`settings.tabs.profile.items.${description}`),
                  ),
                )}
              </Card>
              <Card>
                <AppText variant="heading">{t('settings.tabs.notifications.title')}</AppText>
                {NOTIFICATION_TOGGLES.map((name) =>
                  serverToggle(name, t(`settings.tabs.notifications.items.${name}`)),
                )}
                <AppText variant="small" muted>
                  {t('app.settings.noPush')}
                </AppText>
              </Card>
            </>
          )}
        </View>
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  columns: { gap: space.l },
  wide: { flexDirection: 'row', alignItems: 'flex-start' },
  stack: { gap: space.l },
  column: { flex: 1 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
});
