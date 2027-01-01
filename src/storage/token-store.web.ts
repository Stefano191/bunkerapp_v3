const KEY = 'historicalwartracker.session';

/**
 * Browsers have no secure storage for scripts. The token is kept only for the
 * lifetime of the tab, which limits how long a stolen or shared profile exposes it.
 */
export const tokenStore = {
  get: async () => window.sessionStorage.getItem(KEY),
  set: async (token: string) => window.sessionStorage.setItem(KEY, token),
  clear: async () => window.sessionStorage.removeItem(KEY),
};
