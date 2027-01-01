import { useCallback, useEffect, useRef, useState } from 'react';

import type { RemoteApi } from '@/data/remote/api';
import {
  createSettingsSync,
  fetchServerSettings,
  toLocalSettings,
  type ServerSettings,
  type SettingsSync,
} from '@/data/remote/profile';
import { useAsync } from '@/data/use-async';
import { LANGUAGES, setLanguage, type LanguageCode } from '@/i18n';
import { useSettings } from '@/state/settings';

/**
 * The settings stored in the account. When they arrive they replace the local choices,
 * as in the web app; `change` writes back and is a no-op while signed out.
 */
export function useAccountSettings(api: RemoteApi | null) {
  const { update } = useSettings();
  const load = useAsync(api ? 'account-settings' : null, () => fetchServerSettings(api!));
  const loaded = api && load.status === 'ready' ? load.data : null;
  const [changed, setChanged] = useState<{ from: ServerSettings; to: ServerSettings }>();
  const [failed, setFailed] = useState(false);
  const sync = useRef<SettingsSync | null>(null);

  useEffect(() => {
    if (!api || !loaded) return;
    sync.current = createSettingsSync(api, loaded);
    update(toLocalSettings(loaded));
    const language = LANGUAGES.find((code): code is LanguageCode => code === loaded.language);
    if (language) setLanguage(language).catch(() => undefined);
    return () => {
      sync.current = null;
    };
  }, [api, loaded, update]);

  const change = useCallback(
    async (task: (current: SettingsSync) => Promise<ServerSettings>) => {
      const current = sync.current;
      if (!current || !loaded) return;
      setFailed(false);
      try {
        const to = await task(current);
        setChanged({ from: loaded, to });
      } catch {
        setFailed(true);
      }
    },
    [loaded],
  );

  return {
    loading: load.status === 'loading',
    loadError: load.status === 'error' ? load.message : null,
    retry: load.retry,
    server: loaded && (changed?.from === loaded ? changed.to : loaded),
    failed,
    change,
  };
}
