/** Browsers cannot guide turn by turn; phones get the real screen (`.native`). */
import { useTranslation } from 'react-i18next';

import { StateView } from '@/components/state-view';
import type { TravelMode } from '@/domain/navigation';
import { openDirections } from '@/services/external-navigation';

import type { Destination } from './use-navigation';

export function NavigationScreen({ destination }: { destination: Destination; mode?: TravelMode }) {
  const { t } = useTranslation();
  return (
    <StateView
      title={t('app.nav.webOnly')}
      action={{
        label: t('app.nav.openDirections'),
        onPress: () => {
          openDirections(destination.coordinates, destination.name).catch(() => undefined);
        },
      }}
    />
  );
}
