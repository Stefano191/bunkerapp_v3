import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { SignedInPage } from '@/features/contributions/common';
import { parseDegrees } from '@/features/contributions/new-location-form';
import { useExplore } from '@/state/explore';

/** Places are added on the map; this address (and the account menu) leads there. */
export default function NewLocationScreen() {
  const { t } = useTranslation();
  // A link can pass the position of the place as ?lat=&lng=.
  const { lat, lng } = useLocalSearchParams<{ lat?: string; lng?: string }>();
  return (
    <SignedInPage title={t('new_location.title')}>
      {() => <OpenPicker lat={lat} lng={lng} />}
    </SignedInPage>
  );
}

function OpenPicker({ lat, lng }: { lat?: string; lng?: string }) {
  const { startAdding } = useExplore();
  useEffect(() => {
    const latitude = parseDegrees(lat ?? '', 90);
    const longitude = parseDegrees(lng ?? '', 180);
    if (latitude === null || longitude === null) startAdding();
    else startAdding({ latitude, longitude }, true);
    router.dismissTo('/');
  }, [lat, lng, startAdding]);
  return null;
}
