import { fromLiveId } from '@/data/remote/mappers';
import { useAsync, useLastReady } from '@/data/use-async';
import { useSession } from '@/state/session';

const NONE: ReadonlyMap<number, string | null> = new Map();

/** Photos for the places in a list, by list id. Only signed-in places have them. */
export function useThumbnails(listIds: readonly string[]): (id: string) => string | undefined {
  const { api } = useSession();
  const ids = listIds
    .map(fromLiveId)
    .filter((id): id is number => id !== null)
    .slice(0, 101);
  const state = useAsync(api && ids.length > 0 ? `thumbnails:${ids.join()}` : null, () =>
    api!.photoPaths(ids),
  );
  const found = useLastReady(state) ?? NONE;

  return (listId) => {
    const id = fromLiveId(listId);
    const path = id === null ? null : found.get(id);
    return path ? api?.photoUrl(path) : undefined;
  };
}
