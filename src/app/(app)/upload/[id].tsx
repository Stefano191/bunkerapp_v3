import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { StateView } from '@/components/state-view';
import type { RemoteApi } from '@/data/remote/api';
import { fromLiveId } from '@/data/remote/mappers';
import { useAsync } from '@/data/use-async';
import { SignedInPage } from '@/features/contributions/common';
import { PhotoUploader } from '@/features/uploads/photo-uploader';

export default function UploadScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const locationId = fromLiveId(id);
  return (
    <SignedInPage title={t('uploader.title')}>
      {(api) =>
        locationId === null ? (
          <StateView title={t('app.upload.onlyServer')} />
        ) : (
          <Upload key={locationId} api={api} locationId={locationId} />
        )
      }
    </SignedInPage>
  );
}

function Upload({ api, locationId }: { api: RemoteApi; locationId: number }) {
  const place = useAsync(String(locationId), () => api.location(locationId));
  const name = place.status === 'ready' ? place.data.location.name : undefined;
  return <PhotoUploader api={api} locationId={locationId} placeName={name} />;
}
