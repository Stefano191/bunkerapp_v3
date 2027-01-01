import type { ImagePickerAsset } from 'expo-image-picker';
import type { RefObject } from 'react';

/** Dropping files is a browser feature; devices use the camera and gallery. */
export function useFileDrop(
  _target: RefObject<unknown>,
  _onDrop: (assets: ImagePickerAsset[]) => void,
): boolean {
  return false;
}
