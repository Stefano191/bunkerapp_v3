import { useFocusEffect } from 'expo-router';
import { useCallback, useSyncExternalStore } from 'react';

import type { RemoteApi } from '@/data/remote/api';
import { fetchCart, type Cart, type Checkout } from '@/data/remote/webshop';
import { i18n } from '@/i18n/instance';

export type CartState = {
  /** False until the cart has been read once. */
  loaded: boolean;
  cart: Cart | null;
  error: string | null;
};

export type PendingPayment = Checkout & { totalCents: number };

function createStore(api: RemoteApi) {
  let state: CartState = { loaded: false, cart: null, error: null };
  let latest = 0;
  const listeners = new Set<() => void>();
  const set = (next: CartState) => {
    state = next;
    listeners.forEach((listener) => listener());
  };

  return {
    get: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Returns the fresh cart, and throws when it cannot be read. */
    async load(): Promise<Cart | null> {
      const request = ++latest;
      try {
        const cart = await fetchCart(api);
        if (request === latest) set({ loaded: true, cart, error: null });
        return cart;
      } catch (error) {
        const message =
          error instanceof Error ? error.message : i18n.t('app.common.somethingWrong');
        if (request === latest) set({ ...state, error: message });
        throw error;
      }
    },
    /** The payment created by the last checkout in this session. */
    payment: null as PendingPayment | null,
  };
}

// One store per session, so signing out drops the previous user's cart.
const stores = new WeakMap<RemoteApi, ReturnType<typeof createStore>>();

export function cartStore(api: RemoteApi) {
  let store = stores.get(api);
  if (!store) {
    store = createStore(api);
    stores.set(api, store);
  }
  return store;
}

/** The server's cart, shared between screens and re-read whenever a screen is focused. */
export function useCart(api: RemoteApi) {
  const store = cartStore(api);
  const state = useSyncExternalStore(store.subscribe, store.get, store.get);
  const refresh = useCallback(() => {
    store.load().catch(() => undefined);
  }, [store]);
  useFocusEffect(refresh);
  return { ...state, refresh, load: store.load };
}
