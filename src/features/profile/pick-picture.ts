import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import { toPhotoPart } from '@/features/uploads/photo-part';
import { i18n } from '@/i18n/instance';

/** Opens the photo library; the photo is cropped in the editor. Null when cancelled. */
export async function pickProfilePicture(): Promise<ImagePicker.ImagePickerAsset | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.9,
    // Delivers HEIC photos as JPEG.
    preferredAssetRepresentationMode:
      ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });
  return result.canceled ? null : result.assets[0];
}

/** The upload body for the edited picture. */
export async function profilePicturePart(asset: ImagePicker.ImagePickerAsset): Promise<Blob> {
  if (Platform.OS === 'web') return (await toPhotoPart(asset)).image;
  const base64 = await new File(asset.uri).base64();
  if (!base64) throw new Error(i18n.t('app.errors.photoUnreadable'));
  return nativeFilePart(asset.uri, base64);
}

/**
 * The native fetch builds multipart bodies from `bytes()`, React Native's own from `uri`.
 * Neither needs a real Blob.
 */
export function nativeFilePart(uri: string, base64: string): Blob {
  const part = {
    uri,
    name: 'image.jpg',
    type: 'image/jpeg',
    bytes: async () => Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)),
  };
  return part as unknown as Blob;
}
