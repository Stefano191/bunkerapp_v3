import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/app-text';
import { Banner } from '@/components/banner';
import { Button } from '@/components/button';
import { Card } from '@/components/page';
import { StateView } from '@/components/state-view';
import type { RemoteApi } from '@/data/remote/api';
import { REPORT_MAX, REPORT_MIN, sendReport } from '@/data/remote/contributions';
import { fromLiveId } from '@/data/remote/mappers';
import { useAsync } from '@/data/use-async';
import { goTo, SignedInPage, TextField } from '@/features/contributions/common';

export default function ReportScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const locationId = fromLiveId(id);
  return (
    <SignedInPage title={t('location_popup.information.report_fault.title')}>
      {(api) =>
        locationId === null ? (
          <StateView title={t('app.report.onlyServer')} />
        ) : (
          <ReportForm key={locationId} api={api} locationId={locationId} />
        )
      }
    </SignedInPage>
  );
}

function ReportForm({ api, locationId }: { api: RemoteApi; locationId: number }) {
  const { t } = useTranslation();
  const place = useAsync(String(locationId), () => api.location(locationId));
  const [message, setMessage] = useState('');
  const [state, setState] = useState<'editing' | 'sending' | 'sent' | 'failed'>('editing');
  const name = place.status === 'ready' ? place.data.location.name : t('app.report.place');
  // Line breaks do not count towards the minimum length.
  const longEnough = message.replace(/[\r\n]/g, '').trim().length >= REPORT_MIN;

  const submit = async () => {
    setState('sending');
    try {
      await sendReport(api, locationId, message.trim());
      setState('sent');
    } catch {
      setState('failed');
    }
  };

  const leave = () => (router.canGoBack() ? router.back() : goTo(`/location/hwt-${locationId}`));

  if (state === 'sent') {
    return (
      <Card>
        <AppText accessibilityLiveRegion="polite">
          {t('location_popup.information.report_fault.success')}
        </AppText>
        <Button label={t('app.common.back')} variant="primary" onPress={leave} />
      </Card>
    );
  }

  return (
    <Card>
      <AppText variant="heading">{name}</AppText>
      <AppText>{t('location_popup.information.report_fault.description')}</AppText>
      <TextField
        label={t('location_popup.information.report_fault.title')}
        placeholder={t('location_popup.information.report_fault.textarea_placeholder')}
        multiline
        maxLength={REPORT_MAX}
        editable={state !== 'sending'}
        value={message}
        onChangeText={setMessage}
        error={
          message.length > 0 && !longEnough
            ? t('location_popup.information.report_fault.errors.Vul minimaal 10 tekens in')
            : undefined
        }
      />
      <AppText variant="small" muted>
        {t('app.report.sentAs', { id: locationId })}
      </AppText>
      {state === 'failed' && (
        <Banner message={t('location_popup.information.report_fault.errors.Er is iets misgegaan')} />
      )}
      <Button
        label={t('location_popup.information.report_fault.report')}
        variant="primary"
        disabled={!longEnough || state === 'sending'}
        onPress={submit}
      />
      <Button label={t('location_popup.information.report_fault.cancel')} onPress={leave} />
    </Card>
  );
}
