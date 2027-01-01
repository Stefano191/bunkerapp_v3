import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/app-text';
import { Banner } from '@/components/banner';
import { setVisited, visitedIds } from '@/data/remote/contributions';
import { useAsync } from '@/data/use-async';
import { useSession } from '@/state/session';

type Sync = { id: number; state: 'saving' | 'saved' | 'removed-locally' | 'failed'; error?: string };

/** Keeps the account in step with the "Visited" button for places on bunkerapp.nl. */
export function useVisitedSync(locationId: number | null) {
  const { api } = useSession();
  const [sync, setSync] = useState<Sync | null>(null);
  const account = useAsync(api && locationId !== null ? `visited:${locationId}` : null, () =>
    visitedIds(api!).then((ids) => ids.has(locationId!)),
  );
  const current = sync?.id === locationId ? sync : null;
  const onAccount =
    current?.state === 'saved' || (account.status === 'ready' && account.data === true);

  const write = () => {
    if (!api || locationId === null) return;
    const id = locationId;
    setSync({ id, state: 'saving' });
    // A later toggle replaces the pending state, so this result is then ignored.
    const settle = (next: Sync) =>
      setSync((s) => (s?.id === id && s.state === 'saving' ? next : s));
    setVisited(api, id).then(
      () => settle({ id, state: 'saved' }),
      (error: unknown) =>
        settle({ id, state: 'failed', error: error instanceof Error ? error.message : '' }),
    );
  };

  return {
    /** True when turning "Visited" on would add to the account, which cannot be undone. */
    writesToAccount: Boolean(api) && locationId !== null && !onAccount,
    /** Call with the new value of the local "Visited" flag. */
    changed(visited: boolean) {
      if (!api || locationId === null) return;
      if (!visited) setSync({ id: locationId, state: 'removed-locally' });
      else if (!onAccount) write();
    },
    status: !api || locationId === null ? null : (
      <VisitedStatus sync={current} onAccount={onAccount} retry={write} />
    ),
  };
}

function VisitedStatus({
  sync,
  onAccount,
  retry,
}: {
  sync: Sync | null;
  onAccount: boolean;
  retry: () => void;
}) {
  const { t } = useTranslation();
  if (sync?.state === 'failed') {
    return (
      <Banner
        message={t('app.sync.failed', { error: sync.error })}
        action={{ label: t('app.common.tryAgain'), onPress: retry }}
      />
    );
  }
  const message =
    sync?.state === 'saving'
      ? t('app.sync.saving')
      : sync?.state === 'removed-locally'
        ? t('app.sync.cannotRemove')
        : onAccount
          ? t('app.sync.fromAccount')
          : null;
  return message === null ? null : (
    <AppText variant="small" muted accessibilityLiveRegion="polite">
      {message}
    </AppText>
  );
}
