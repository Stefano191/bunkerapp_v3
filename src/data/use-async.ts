import { useCallback, useEffect, useState } from 'react';

import { i18n } from '@/i18n/instance';

export type AsyncState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: T };

/**
 * Runs `load` whenever `key` changes; `null` means there is nothing to load.
 * Results of superseded requests are ignored.
 */
export function useAsync<T>(
  key: string | null,
  load: () => Promise<T>,
): AsyncState<T> & { retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const request = key === null ? null : `${attempt}:${key}`;
  const [result, setResult] = useState<{ request: string; state: AsyncState<T> } | null>(null);

  useEffect(() => {
    if (request === null) return;
    let cancelled = false;
    load()
      .then(
        (data): AsyncState<T> => ({ status: 'ready', data }),
        (error: unknown): AsyncState<T> => ({
          status: 'error',
          message: error instanceof Error ? error.message : i18n.t('app.common.somethingWrong'),
        }),
      )
      .then((state) => {
        if (!cancelled) setResult({ request, state });
      });
    return () => {
      cancelled = true;
    };
    // `load` is identified by `key`; its identity changes on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const state: AsyncState<T> =
    request === null
      ? { status: 'idle' }
      : result?.request === request
        ? result.state
        : { status: 'loading' };

  return { ...state, retry };
}

/** The most recent successful result, so content does not flicker while reloading. */
export function useLastReady<T>(state: AsyncState<T>): T | null {
  const [last, setLast] = useState<T | null>(null);
  if (state.status === 'ready' && state.data !== last) setLast(state.data);
  return state.status === 'ready' ? state.data : last;
}

export function useDebounced<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
