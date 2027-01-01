/** The server's places on a phone map: its tile layers, country flags and round photos. */
import {
  GeoJSONSource,
  Images,
  Layer,
  VectorSource,
  type LayerProps,
} from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Image } from 'react-native';

import { flagSource } from '@/components/flag';

import type { MapContent, PhotoBubble } from './map-contract';
import {
  FILTERED_SOURCES,
  PHOTO_IMAGE_LIMIT,
  PHOTO_SOURCE,
  photoCollection,
  photoImageName,
} from './server-layers';

type AnyFilter = Extract<LayerProps, { type: 'circle' }>['filter'];

/** The map component downloads one image at a time, so they are first fetched in parallel. */
function useFetched(urls: readonly string[]): ReadonlySet<string> {
  const [fetched, setFetched] = useState<ReadonlySet<string>>(() => new Set());
  const requested = useRef(new Set<string>());
  useEffect(() => {
    for (const url of urls) {
      if (requested.current.has(url)) continue;
      requested.current.add(url);
      Image.prefetch(url).then(
        () => setFetched((current) => new Set(current).add(url)),
        () => requested.current.delete(url),
      );
    }
  }, [urls]);
  return fetched;
}

/**
 * The map component never frees an image it was given, so past the limit it is
 * replaced (a new `generation`) with only the current photos.
 */
function usePhotoImages(photos: readonly PhotoBubble[]) {
  const fetched = useFetched(useMemo(() => photos.map((p) => p.url), [photos]));
  const ready = useMemo(() => photos.filter((p) => fetched.has(p.url)), [photos, fetched]);
  const [held, setHeld] = useState<{ generation: number; images: Record<string, string> }>({
    generation: 0,
    images: {},
  });
  const added = ready.filter((p) => !(photoImageName(p.id) in held.images));
  if (added.length > 0) {
    const full = Object.keys(held.images).length + added.length > PHOTO_IMAGE_LIMIT;
    const entries = (full ? ready : added).map((p) => [photoImageName(p.id), p.url]);
    setHeld({
      generation: held.generation + (full ? 1 : 0),
      images: { ...(!full && held.images), ...Object.fromEntries(entries) },
    });
  }
  return { ready, ...held };
}

/** `beforeId` keeps the places under a layer drawn over them, such as a turn arrow. */
export function PlaceLayers({ content, beforeId }: { content: MapContent; beforeId?: string }) {
  const { sources, layers, filter } = content;
  // Country flags are added when a marker first needs one.
  const [flags, setFlags] = useState<Record<string, number>>({});
  const addFlag = ({ nativeEvent }: { nativeEvent: { image: string } }) => {
    const id = nativeEvent.image;
    const source = flagSource(id);
    if (source !== undefined) {
      setFlags((current) => (id in current ? current : { ...current, [id]: source }));
    }
  };
  const photos = usePhotoImages(content.photos);
  const photoData = useMemo(() => photoCollection(photos.ready), [photos.ready]);

  return (
    <>
      <Images images={flags} onImageMissing={addFlag} />
      <Images key={photos.generation} images={photos.images} />
      {Object.entries(sources).map(([id, source]) =>
        id === PHOTO_SOURCE ? (
          <GeoJSONSource key={id} id={id} data={photoData} />
        ) : (
          <VectorSource
            key={id}
            id={id}
            tiles={source.tiles as string[]}
            minzoom={source.minzoom as number | undefined}
            maxzoom={source.maxzoom as number | undefined}
          />
        ),
      )}
      {layers.map((raw) => {
        const layer = raw as unknown as LayerProps & { id: string };
        const filtered = FILTERED_SOURCES.includes(raw.source as string);
        return (
          <Layer
            key={layer.id}
            {...layer}
            {...(beforeId && { beforeId })}
            {...(filtered && { filter: (filter ?? undefined) as AnyFilter })}
          />
        );
      })}
    </>
  );
}
