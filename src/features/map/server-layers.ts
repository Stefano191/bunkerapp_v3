/** Small helpers shared by the web and native renderers of the server layers. */
import { FLAG_CODES } from '@/domain/live-map';

import type { PhotoBubble } from './map-contract';

export const SERVER_INTERACTIVE = ['markers-circle', 'polygons'];
export const PHOTO_SOURCE = 'map-rounded-images';
/** Sources whose features carry the filterable tile properties. */
export const FILTERED_SOURCES = ['map-markers', 'map-polygons'];

/** Below this zoom markers are dots too dense to pick; a press zooms in instead. */
export const PICK_MIN_ZOOM = 9;

const NAME_LAYERS = ['markers-symbols', 'polygons-symbols', 'polygons-symbol-middle'];

/** Names of visited places are drawn in green, as in the web app. */
export function highlightVisited(
  layers: readonly Record<string, unknown>[],
  visitedIds: readonly number[],
): Record<string, unknown>[] {
  return layers.map((layer) => {
    if (!NAME_LAYERS.includes(layer.id as string) || visitedIds.length === 0) return layer;
    const paint = layer.paint as Record<string, unknown> | undefined;
    return {
      ...layer,
      paint: {
        ...paint,
        'text-color': [
          'case',
          ['in', ['get', 'id'], ['literal', visitedIds]],
          '#4ade80',
          paint?.['text-color'] ?? '#ffffff',
        ],
      },
    };
  });
}

export const flagUrl = (textureBase: string, code: string) =>
  `${textureBase}/assets/img/flags/${code}.png`;
export const isFlagImage = (id: string) => FLAG_CODES.includes(id);
export const photoImageName = (id: number) => `photo-${id}`;
/** Photo images kept loaded before those no longer in view are freed (about 20 kB each). */
export const PHOTO_IMAGE_LIMIT = 300;

export function photoCollection(photos: readonly PhotoBubble[]) {
  return {
    type: 'FeatureCollection' as const,
    features: photos.map((photo) => ({
      type: 'Feature' as const,
      id: photo.id,
      geometry: {
        type: 'Point' as const,
        coordinates: [photo.coordinates.longitude, photo.coordinates.latitude],
      },
      properties: { id: photo.id, imageUrl: photoImageName(photo.id) },
    })),
  };
}
