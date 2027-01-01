/** Keyboard shortcuts for the topmost full-screen photo view, in browsers. */
import { useEffect, useRef } from 'react';

/** Returns true when the key was used; Escape never reaches the page behind. */
type Handler = (event: KeyboardEvent) => boolean;

const handlers: { current: Handler }[] = [];

function onKeyDown(event: KeyboardEvent) {
  const used = handlers.at(-1)?.current(event) ?? false;
  if (used) event.preventDefault();
  // The modal itself closes on Escape; the popup or chat behind must not as well.
  if (used || event.key === 'Escape') event.stopPropagation();
}

export function useModalKeys(handler: Handler) {
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    if (typeof document === 'undefined') return;
    handlers.push(latest);
    if (handlers.length === 1) window.addEventListener('keydown', onKeyDown, true);
    return () => {
      handlers.splice(handlers.lastIndexOf(latest), 1);
      if (handlers.length === 0) window.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);
}
