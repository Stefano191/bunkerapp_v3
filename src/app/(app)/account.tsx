import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Icon } from '@/components/icon';
import { CHAT_ENTRY, MENU_GROUPS } from '@/components/menu-entries';
import { Card, Page } from '@/components/page';
import { Tappable } from '@/components/tappable';
import { AccountNews, AccountOverview } from '@/features/account/account-overview';
import { useUnreadCount } from '@/features/chat/chat-provider';
import { UnreadBadge } from '@/features/chat/parts';
import { useSession } from '@/state/session';
import { radius, space, useTheme } from '@/theme';

/** The menu: the account and everything that can be opened. */
export default function MenuScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const { api } = useSession();
  const unread = useUnreadCount();

  return (
    <Page title={t('app.tabs.menu')}>
      {api && <AccountOverview api={api} />}

      <View style={styles.groups}>
        {MENU_GROUPS.map((group) => (
          <Card key={group.title} style={styles.group}>
            <AppText variant="heading">{t(group.title)}</AppText>
            <View>
              {group.entries.map((entry) => (
                <Tappable
                  key={entry.label}
                  accessibilityRole="link"
                  accessibilityLabel={t(entry.label)}
                  onPress={() => router.push(entry.href)}
                  pressScale={0.99}
                  style={styles.entry}>
                  <View style={[styles.icon, { backgroundColor: theme.surfaceMuted }]}>
                    <Icon name={entry.icon} color={theme.accent} />
                  </View>
                  <AppText style={styles.label}>{t(entry.label)}</AppText>
                  {entry === CHAT_ENTRY && unread > 0 && <UnreadBadge count={unread} />}
                  <Icon name="chevron" color={theme.textMuted} size={18} />
                </Tappable>
              ))}
            </View>
          </Card>
        ))}
      </View>

      {api && <AccountNews api={api} />}
    </Page>
  );
}

const styles = StyleSheet.create({
  groups: { flexDirection: 'row', flexWrap: 'wrap', gap: space.l },
  group: { flexGrow: 1, flexBasis: 300, gap: space.s },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    minHeight: 52,
    borderRadius: radius.m,
    overflow: 'hidden',
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: radius.m,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { flex: 1, fontWeight: '600' },
});
