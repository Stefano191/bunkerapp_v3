import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/app-text';
import { StateView } from '@/components/state-view';
import type { RemoteApi } from '@/data/remote/api';
import { fetchStatistics, profilePictureUrl, type Score } from '@/data/remote/support';
import { useAsync } from '@/data/use-async';
import { formatNumber } from '@/i18n/format';

import { Accordion } from './accordion';
import { Person } from './person';

/** Data set totals and contributor highscores for a signed-in user. */
export function StatisticsSections({ api }: { api: RemoteApi }) {
  const { t } = useTranslation();
  const stats = useAsync('statistics', () => fetchStatistics(api));

  if (stats.status === 'error') {
    return (
      <StateView
        title={t('support.about.highscore.stats.title')}
        message={stats.message}
        action={{ label: t('default.retry'), onPress: stats.retry }}
      />
    );
  }
  if (stats.status !== 'ready') {
    return <StateView loading title={t('support.about.highscore.stats.title')} />;
  }

  const ranking = (rows: Score[]) =>
    rows.map((row, index) => (
      <Person
        key={`${index}-${row.name}`}
        rank={index + 1}
        name={row.name}
        picture={profilePictureUrl(api, row.picture)}
        score={row.count}
      />
    ));

  return (
    <>
      <Accordion title={t('support.about.highscore.stats.title')}>
        <AppText muted>{t('support.about.highscore.stats.explanation')}</AppText>
        <AppText>
          {t('support.about.highscore.stats.total_locations')}:{' '}
          {formatNumber(stats.data.locations)}
        </AppText>
        <AppText>
          {t('support.about.highscore.stats.total_pictures')}:{' '}
          {formatNumber(stats.data.photos)}
        </AppText>
      </Accordion>
      <Accordion title={t('support.about.highscore.updates.title')}>
        <AppText muted>{t('support.about.highscore.updates.explanation2')}</AppText>
        {ranking(stats.data.topLocations)}
      </Accordion>
      <Accordion title={t('support.about.highscore.pictures.title')}>
        <AppText muted>{t('support.about.highscore.pictures.explanation3')}</AppText>
        {ranking(stats.data.topPhotos)}
      </Accordion>
    </>
  );
}
