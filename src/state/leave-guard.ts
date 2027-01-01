/**
 * A page with unsaved work asks before the menu takes you elsewhere. Closing it is
 * guarded by the navigator itself (`usePreventRemove`).
 */
type Guard = (proceed: () => void) => void;

let current: Guard | null = null;

export function guardLeaving(guard: Guard) {
  current = guard;
  return () => {
    if (current === guard) current = null;
  };
}

export const leaveThen = (proceed: () => void) => (current ? current(proceed) : proceed());
