import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/page';
import { StateView } from '@/components/state-view';
import { useAsync } from '@/data/use-async';
import type { RemoteApi } from '@/data/remote/api';
import { localized } from '@/data/remote/webshop';
import { formatNumber } from '@/i18n/format';
import { useSession } from '@/state/session';
import { radius, space, useTheme } from '@/theme';

/** Read-only profile and data set totals for a signed-in user. */
export function AccountOverview({ api }: { api: RemoteApi }) {
  const { t } = useTranslation();
  const { username, signOut } = useSession();
  const stats = useAsync('stats', () => api.accountStats());
  const totals = useAsync('totals', () => api.totals());

  return (
    <Card>
      <View style={styles.header}>
        <AppText variant="heading">{username ?? t('app.overview.signedIn')}</AppText>
        <Button label={t('app.common.signOut')} pill onPress={signOut} />
      </View>
      {stats.status === 'ready' ? (
        <View style={styles.stats}>
          <Stat label={t('app.overview.photosUploaded')} value={stats.data.photos} />
          <Stat label={t('app.overview.placesAdded')} value={stats.data.locations} />
          <Stat label={t('app.overview.placesViewed')} value={stats.data.viewed} />
          <Stat label={t('app.overview.placesVisited')} value={stats.data.visited.length} />
        </View>
      ) : stats.status === 'error' ? (
        <StateView title={t('app.overview.profileUnavailable')} message={stats.message} />
      ) : (
        <StateView loading title={t('app.overview.loadingProfile')} />
      )}
      {totals.status === 'ready' && (
        <AppText muted variant="small">
          {t('app.overview.totals', {
            places: formatNumber(totals.data.locations),
            photos: formatNumber(totals.data.photos),
          })}
        </AppText>
      )}
    </Card>
  );
}

/** Previews of the latest app news. */
export function AccountNews({ api }: { api: RemoteApi }) {
  const { t, i18n } = useTranslation();
  const news = useAsync('news', () => api.news());

  return (
    <Card>
      <AppText variant="heading">{t('app.overview.news')}</AppText>
      {news.status === 'ready' ? (
        news.data.slice(0, 3).map((item) => (
          <View key={item.id} style={styles.news}>
            <AppText style={styles.newsTitle}>
              {localized(i18n.language, item.title, item.titleEn)}
            </AppText>
            <AppText variant="small" muted>
              {item.date} · {item.author}
            </AppText>
            <AppText variant="small" numberOfLines={3}>
              {localized(i18n.language, item.message, item.messageEn)}
            </AppText>
          </View>
        ))
      ) : news.status === 'error' ? (
        <AppText muted>{news.message}</AppText>
      ) : (
        <AppText muted>{t('app.overview.loadingNews')}</AppText>
      )}
      <Button label={t('app.overview.allNews')} pill onPress={() => router.push('/support/news')} />
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  const theme = useTheme();
  return (
    <View style={[styles.stat, { backgroundColor: theme.surfaceMuted }]}>
      <AppText style={[styles.value, { color: theme.accent }]}>{formatNumber(value)}</AppText>
      <AppText variant="small" muted>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  stat: { flexGrow: 1, flexBasis: 140, padding: space.m, borderRadius: radius.m },
  value: { fontSize: 28, lineHeight: 34, fontWeight: '800' },
  news: { gap: 2 },
  newsTitle: { fontWeight: '700' },
});
