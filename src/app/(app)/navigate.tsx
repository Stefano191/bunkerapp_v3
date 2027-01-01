import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { StateView } from '@/components/state-view';
import { NavigationScreen } from '@/features/navigation/navigation-screen';
import { RoamScreen } from '@/features/roam/roam-screen';
import type { ModeChoice } from '@/features/roam/roam';

const CHOICES: ModeChoice[] = ['detect', 'walk', 'bike', 'car'];
const TRAVEL_MODES = ['auto', 'bicycle', 'pedestrian'] as const;

export default function NavigateRoute() {
  const { t } = useTranslation();
  const { name, lat, lng, mode, roam, id } = useLocalSearchParams<{
    name?: string;
    lat?: string;
    lng?: string;
    /** The place headed for, when known. */
    id?: string;
    /** How to travel to the destination. */
    mode?: string;
    /** Without a destination: explore around, travelling this way. */
    roam?: string;
  }>();
  const latitude = Number(lat);
  const longitude = Number(lng);
  const valid = lat && lng && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;

  return (
    <>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      {roam && !lat && !lng ? (
        <RoamScreen initialChoice={CHOICES.find((choice) => choice === roam) ?? 'detect'} />
      ) : valid ? (
        <NavigationScreen
          destination={{
            id,
            name: name || t('app.nav.destination'),
            coordinates: { latitude, longitude },
          }}
          mode={TRAVEL_MODES.find((travel) => travel === mode)}
        />
      ) : (
        <StateView title={t('app.nav.nothing')} />
      )}
    </>
  );
}
