import * as SecureStore from 'expo-secure-store';

const KEY = 'historicalwartracker.session';

/** Keychain on iOS, Keystore-backed storage on Android. */
export const tokenStore = {
  get: () => SecureStore.getItemAsync(KEY),
  set: (token: string) => SecureStore.setItemAsync(KEY, token),
  clear: () => SecureStore.deleteItemAsync(KEY),
};
