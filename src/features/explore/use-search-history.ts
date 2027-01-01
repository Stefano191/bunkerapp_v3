import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { z } from 'zod';

const KEY = 'historicalwartracker.search-history';
export const HISTORY_LIMIT = 8;
const stored = z.array(z.string()).catch([]);

/** Newest first, each search once. */
export const withSearch = (history: readonly string[], query: string) => {
  const text = query.trim();
  if (text.length < 2) return [...history];
  const other = history.filter((entry) => entry.toLowerCase() !== text.toLowerCase());
  return [text, ...other].slice(0, HISTORY_LIMIT);
};

/** What was searched for on this device. */
export function useSearchHistory() {
  const [history, setHistory] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve()
      .then(() => AsyncStorage.getItem(KEY))
      .then((raw) => {
        const saved = stored.parse(raw ? JSON.parse(raw) : []);
        if (!cancelled && saved.length > 0) setHistory(saved);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const change = useCallback((edit: (current: string[]) => string[]) => {
    setHistory((current) => {
      const next = edit(current);
      Promise.resolve()
        .then(() => AsyncStorage.setItem(KEY, JSON.stringify(next)))
        .catch(() => undefined);
      return next;
    });
  }, []);

  return {
    history,
    remember: useCallback((query: string) => change((h) => withSearch(h, query)), [change]),
    forget: useCallback(
      (query: string) => change((h) => h.filter((entry) => entry !== query)),
      [change],
    ),
    clear: useCallback(() => change(() => []), [change]),
  };
}
