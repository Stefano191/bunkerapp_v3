import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/app-text';
import { Page } from '@/components/page';
import { Accordion } from '@/features/support/accordion';
import { Person } from '@/features/support/person';
import { StatisticsSections } from '@/features/support/statistics';
import { useSession } from '@/state/session';

export default function AboutScreen() {
  const { t } = useTranslation();
  const { api } = useSession();
  const title = t('support.menu_items.about');
  const archaeologist = t('support.about.team.archeoloog');
  const developer = t('support.about.team.developer');
  const designer = t('support.about.team.designer');

  const team = [
    { name: 'Stefano van Poelgeest', detail: `${developer}\n${archaeologist}` },
    { name: 'Rene van Poelgeest', detail: `${t('app.support.bunkerKing')}\n${archaeologist}` },
    { name: 'Richard van Poelgeest', detail: archaeologist },
    {
      name: 'Renaldo van Poelgeest',
      detail: `${archaeologist}\n${t('app.support.passedAway')}`,
    },
    { name: 'Ruud Overvliet', detail: archaeologist },
    { name: 'William Steenvoorden', detail: archaeologist },
    { name: 'Rene Walkiers', detail: `${designer}\n${archaeologist}` },
    { name: 'Kymo Vermeulen', detail: archaeologist },
    { name: t('app.support.otherMembers'), detail: t('support.about.team.hbp') },
  ];

  const credits = [
    'B.R.V Archief',
    'PWN Archief',
    'Delfland Archief',
    t('app.support.relikte'),
    t('app.support.books', { name: 'Rudi Rolf' }),
    t('app.support.books', { name: 'Paul & Dolf Harff' }),
    t('app.support.books', { name: 'Alain Chazette' }),
    'Octa (bunkerinfo.nl)',
    'haagsebunkerploeg.com',
    'bunkerfreaks',
    'hbpbunkerforum.nl',
    t('app.support.allHbp'),
    t('app.support.allApp'),
  ];

  const contributors = [
    { name: 'Erik Joosten (Erik1418)', detail: t('support.about.contributors.erik1418') },
    { name: 'Tom Oliviers', detail: t('support.about.contributors.tomoliviers') },
    { name: 'Jan Wullink', detail: t('support.about.contributors.janwullink') },
    { name: 'Octa', detail: t('support.about.contributors.octa') },
    { name: 'Gertjan Al', detail: t('support.about.contributors.gertjanal') },
    { name: 'Rudi Rolf', detail: t('support.about.contributors.rudirolf') },
    { name: 'Tom Snabilie', detail: t('support.about.contributors.tomsnabilie') },
    { name: 'Richard Verbeek', detail: t('support.about.contributors.richardverbeek') },
    { name: 'Bas Vollenbroek', detail: t('support.about.contributors.basvollenbroek') },
  ];

  return (
    <Page title={title}>
      <Stack.Screen options={{ title }} />
      <AppText muted>{t('support.about.Welkom bij de over ons')}</AppText>
      <Accordion title={t('support.about.team.title')}>
        {team.map((person) => (
          <Person key={person.name} {...person} />
        ))}
      </Accordion>
      <Accordion title={t('support.about.team.doelstelling')}>
        <AppText>{t('support.about.team.doelstelling_explanation_2')}</AppText>
      </Accordion>
      <Accordion title={t('support.about.contributors.title')}>
        {contributors.map((person) => (
          <Person key={person.name} {...person} />
        ))}
      </Accordion>
      <Accordion title={t('support.about.credits.title')}>
        <AppText muted>{t('support.about.credits.subtitle')}</AppText>
        {credits.map((credit) => (
          <AppText key={credit}>{credit}</AppText>
        ))}
        <AppText muted>{t('support.about.credits.missing')}</AppText>
      </Accordion>
      {api && <StatisticsSections api={api} />}
    </Page>
  );
}
