import type { ImagePickerAsset } from 'expo-image-picker';

import type { EditableAsset } from '@/features/photos/types';

import type { PhotoPart } from './photo-part';

const MAX_WIDTH = 1500;
export const UPLOAD_MAX_WIDTH: number | undefined = MAX_WIDTH;

/** The picker does not compress in browsers, so large photos are reduced here. */
export async function toPhotoPart(asset: ImagePickerAsset): Promise<PhotoPart> {
  const original: Blob = asset.file ?? (await (await fetch(asset.uri)).blob());
  // The editor already saved a JPEG of the right size; encoding it again only loses quality.
  if ((asset as EditableAsset).edit && original.type === 'image/jpeg' && asset.width <= MAX_WIDTH) {
    return { image: original, filename: 'image.jpg' };
  }
  try {
    const bitmap = await createImageBitmap(original, { imageOrientation: 'from-image' });
    const scale = Math.min(1, MAX_WIDTH / bitmap.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const image = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.7),
    );
    if (image) return { image, filename: 'image.jpg' };
  } catch {
    // A format the browser cannot decode is sent unchanged.
  }
  return { image: original, filename: asset.fileName ?? 'image.jpg' };
}
