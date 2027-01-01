/** Reading a picked photo into Skia and writing the edited one, in browsers. */
import { AlphaType, ColorType, Skia, type SkImage } from '@shopify/react-native-skia';

import type { EditableAsset } from '../types';
import { MAX_EDGE } from './limits';

export async function loadPhoto(asset: EditableAsset): Promise<SkImage> {
  const blob: Blob = asset.file ?? (await (await fetch(asset.uri)).blob());
  // The browser decodes whatever it supports and applies the EXIF orientation.
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('No drawing surface');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const image = Skia.Image.MakeImage(
    {
      width: canvas.width,
      height: canvas.height,
      colorType: ColorType.RGBA_8888,
      alphaType: AlphaType.Opaque,
    },
    Skia.Data.fromBytes(new Uint8Array(pixels.data.buffer)),
    canvas.width * 4,
  );
  if (!image) throw new Error('The photo could not be read');
  return image;
}

export async function savePhoto(bytes: Uint8Array): Promise<{ uri: string; file?: File }> {
  const file = new File([bytes.slice()], 'photo.jpg', { type: 'image/jpeg' });
  return { uri: URL.createObjectURL(file), file };
}
