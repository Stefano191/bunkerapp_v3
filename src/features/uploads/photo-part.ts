import { File } from 'expo-file-system';
import type { ImagePickerAsset } from 'expo-image-picker';

export type PhotoPart = { image: Blob; filename: string };

/** Devices upload photos at the size they were picked or edited. */
export const UPLOAD_MAX_WIDTH: number | undefined = undefined;

/**
 * expo/fetch (the global fetch on devices) rejects React Native's `{ uri }` form
 * parts; it reads objects through `bytes()`.
 */
export async function toPhotoPart(asset: ImagePickerAsset): Promise<PhotoPart> {
  const file = new File(asset.uri);
  const type = asset.mimeType ?? 'image/jpeg';
  const filename = type === 'image/png' ? 'image.png' : 'image.jpg';
  const part = { name: filename, type, bytes: () => file.bytes() };
  return { image: part as unknown as Blob, filename };
}
