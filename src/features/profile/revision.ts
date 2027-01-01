import { useSyncExternalStore } from 'react';

let revision = 0;
const listeners = new Set<() => void>();

/** Call after changing anything the profile screens show, so they load it again. */
export function profileChanged() {
  revision += 1;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useProfileRevision = () =>
  useSyncExternalStore(
    subscribe,
    () => revision,
    () => revision,
  );
