import type { StyleSpecification } from 'maplibre-gl';
import { useMemo } from 'react';
import { Platform } from 'react-native';

import { env } from '@/config/env';
import type { RemoteApi } from '@/data/remote/api';
import { useAsync, useLastReady } from '@/data/use-async';
import { i18n } from '@/i18n/instance';
import type { Settings } from '@/state/settings';

import { toSatelliteStyle } from './basemap';
import { scaleLayers } from './scale-layers';
import { buildServerStyle, type BuiltStyle } from './server-style';

/**
 * Where map textures (flags, photo bubbles) are loaded from. The server sends no
 * CORS headers for images, so in web development the Metro proxy serves them.
 */
export const textureBase = Platform.OS === 'web' && __DEV__ ? '' : env.apiUrl;

/** The open basemap, used when the server's style cannot be. */
export const openStyle = (dark: boolean) =>
  dark ? env.mapStyleUrl.replace(/\/[^/]+$/, '/dark') : env.mapStyleUrl;

async function loadBase(name: Settings['mapStyle']): Promise<StyleSpecification> {
  const satellite = name.startsWith('satellite');
  const response = await fetch(openStyle(name === 'night-navigation'));
  if (!response.ok) throw new Error(i18n.t('app.errors.basemap'));
  const style = (await response.json()) as StyleSpecification;
  return satellite
    ? toSatelliteStyle(style, `${new URL(env.mapStyleUrl).origin}/fonts/{fontstack}/{range}.pbf`)
    : style;
}

/** The server's map style with its own layers split out, or `null` while loading. */
export function useServerStyle(
  api: RemoteApi | null,
  settings: Settings,
): { style: BuiltStyle | null; error: string | null; retry: () => void } {
  const { mapStyle, showFlags, showPhotos, showAreaLabels } = settings;
  const { markerScale, photoScale, textScale } = settings;
  const hidePlaces = settings.hidePlaces;
  const result = useAsync(api ? mapStyle : null, async () => {
    const [server, fallback] = await Promise.all([api!.mapStyle(mapStyle), loadBase(mapStyle)]);
    return buildServerStyle(server, { apiUrl: env.apiUrl, mapboxToken: env.mapboxToken, fallback });
  });

  const built = useLastReady(result);
  const style = useMemo(() => {
    if (!api || !built) return null;
    const hidden = new Set([
      ...(showFlags ? [] : ['markers-symbols-flags']),
      ...(showPhotos ? [] : ['map-rounded-images-symbols']),
      ...(showAreaLabels ? [] : ['menus-symbols']),
    ]);
    // Hidden rather than removed, so toggling never rebuilds the map.
    const sizes = { marker: markerScale, photo: photoScale, text: textScale };
    const layers = scaleLayers(built.overlays.layers, sizes).map((layer) => ({
      ...layer,
      layout: {
        ...(layer.layout as Record<string, unknown> | undefined),
        // Markers and photos lie flat on the ground in the tilted view; names stay upright.
        ...(layer.type === 'symbol' &&
          (layer.layout as Record<string, unknown> | undefined)?.['icon-image'] !== undefined && {
            'icon-pitch-alignment': 'map',
          }),
        visibility: hidePlaces || hidden.has(layer.id as string) ? 'none' : 'visible',
      },
      ...(layer.type === 'circle' && {
        paint: {
          ...(layer.paint as Record<string, unknown> | undefined),
          'circle-pitch-alignment': 'map',
        },
      }),
    }));
    return { ...built, overlays: { ...built.overlays, layers } };
  }, [
    api,
    built,
    showFlags,
    showPhotos,
    showAreaLabels,
    hidePlaces,
    markerScale,
    photoScale,
    textScale,
  ]);

  return {
    style,
    error: result.status === 'error' ? result.message : null,
    retry: result.retry,
  };
}
