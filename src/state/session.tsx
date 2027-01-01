import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { env } from '@/config/env';
import { createRemoteApi, signIn as requestToken, type RemoteApi } from '@/data/remote/api';
import { builderStore } from '@/domain/countries';
import { tileAuth } from '@/services/tile-auth';
import { tokenStore } from '@/storage/token-store';

type SessionValue = {
  /** False while a stored session is being read. */
  ready: boolean;
  /** Present when signed in, which the app requires beyond the sign-in screens. */
  api: RemoteApi | null;
  username: string | null;
  /** The server ended the last session; cleared by signing in again. */
  expired: boolean;
  signIn: (username: string, password: string) => Promise<void>;
  signOut: () => void;
};

const SessionContext = createContext<SessionValue | null>(null);

function usernameFrom(token: string): string | null {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims: unknown = JSON.parse(atob(payload));
    const name = (claims as { username?: unknown }).username;
    return typeof name === 'string' ? name : null;
  } catch {
    return null;
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    let cancelled = false;
    tokenStore
      .get()
      .catch(() => null)
      .then((stored) => {
        if (cancelled) return;
        // Registered before any map can request a tile.
        if (stored) tileAuth.set(env.apiUrl, stored);
        setToken(stored);
        setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const signOut = useCallback(() => {
    tileAuth.clear();
    setToken(null);
    tokenStore.clear().catch(() => undefined);
  }, []);
  const expire = useCallback(() => {
    setExpired(true);
    signOut();
  }, [signOut]);

  const signIn = useCallback(async (username: string, password: string) => {
    // In web development the Metro server forwards sign-in (see metro.config.js).
    const authUrl = Platform.OS === 'web' && __DEV__ ? '' : env.apiUrl;
    const next = await requestToken(authUrl, username.trim(), password);
    // The password is never stored; only the session token is.
    await tokenStore.set(next).catch(() => undefined);
    tileAuth.set(env.apiUrl, next);
    setExpired(false);
    setToken(next);
  }, []);

  const api = useMemo(
    () => (token ? createRemoteApi({ baseUrl: env.apiUrl, token, onUnauthorized: expire }) : null),
    [token, expire],
  );

  // Adds countries listed since the app was built; without it the built-in list is used.
  useEffect(() => {
    api?.countries().then(builderStore.add, () => undefined);
  }, [api]);

  return (
    <SessionContext
      value={{
        ready,
        api,
        username: token ? usernameFrom(token) : null,
        expired,
        signIn,
        signOut,
      }}>
      {children}
    </SessionContext>
  );
}

export function useSession(): SessionValue {
  const value = use(SessionContext);
  if (!value) throw new Error('useSession needs a SessionProvider');
  return value;
}
