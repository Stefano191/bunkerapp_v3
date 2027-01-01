/** The places visited according to the account or this device, numbered as in the tiles. */
import { useMemo } from 'react';

import { fromLiveId } from '@/data/remote/mappers';
import { useAsync } from '@/data/use-async';
import { useSession } from '@/state/session';
import { useUserData } from '@/state/user-data';

export function useVisitedIds(): number[] {
  const { api } = useSession();
  const { records } = useUserData();
  const account = useAsync(api ? 'stats' : null, () => api!.accountStats());
  // The data keeps its identity between renders; the state object around it does not.
  const stats = account.status === 'ready' ? account.data : null;
  return useMemo(() => {
    const ids = new Set(stats?.visited.map((v) => v.id));
    for (const record of Object.values(records)) {
      const liveId = fromLiveId(record.locationId);
      if (liveId !== null && record.visitedAt) ids.add(liveId);
    }
    return [...ids];
  }, [stats, records]);
}
