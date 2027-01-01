import { TransformRequestManager } from '@maplibre/maplibre-react-native';

import { env } from '@/config/env';
import { installTiles } from '@/features/map/tiles';

// PDOK requires applications to send a referer; browsers do that by themselves.
TransformRequestManager.addHeader({
  id: 'pdok-referer',
  name: 'Referer',
  value: `${env.apiUrl}/`,
  match: '^https://service\\.pdok\\.nl/',
});
installTiles();

let headerId: string | null = null;

/** MapLibre Native fetches tiles itself, so the session header is registered with it. */
export const tileAuth = {
  set(baseUrl: string, token: string) {
    tileAuth.clear();
    const prefix = `${baseUrl}/tilesets_service/`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    headerId = TransformRequestManager.addHeader({
      name: 'Authorization',
      value: token,
      match: `^${prefix}`,
    });
  },
  clear() {
    if (headerId) TransformRequestManager.removeHeader(headerId);
    headerId = null;
  },
};
