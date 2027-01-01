import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { z } from 'zod';

import { DEFAULT_LAYOUT, movePanel, type PanelId, type PanelLayout, type Side } from './panel-layout';

const KEY = 'historicalwartracker.panels';

const ids = z.enum(['list', 'details', 'add']);
const sides = z.enum(['left', 'right']);
const stored = z.object({
  order: z.array(ids).length(3),
  side: z.object({ list: sides, details: sides, add: sides }),
  collapsed: z.object({ list: z.boolean(), details: z.boolean(), add: z.boolean() }),
});

/** The desktop panel arrangement, remembered on this device. */
export function usePanelLayout() {
  const [layout, setLayout] = useState(DEFAULT_LAYOUT);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve()
      .then(() => AsyncStorage.getItem(KEY))
      .then((raw) => {
        const parsed = stored.safeParse(raw ? JSON.parse(raw) : null);
        if (!cancelled && parsed.success) setLayout(parsed.data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const update = useCallback((change: (current: PanelLayout) => PanelLayout) => {
    setLayout((current) => {
      const next = change(current);
      Promise.resolve()
        .then(() => AsyncStorage.setItem(KEY, JSON.stringify(next)))
        .catch(() => undefined);
      return next;
    });
  }, []);

  const move = useCallback(
    (id: PanelId, side: Side, before?: PanelId) =>
      update((current) => movePanel(current, id, side, before)),
    [update],
  );
  const setCollapsed = useCallback(
    (id: PanelId, collapsed: boolean) =>
      update((current) => ({
        ...current,
        collapsed: { ...current.collapsed, [id]: collapsed },
      })),
    [update],
  );

  return { layout, move, setCollapsed };
}

export type PanelLayoutControls = ReturnType<typeof usePanelLayout>;
