import type { ImagePickerAsset } from 'expo-image-picker';

import type { EditState } from './editor/state';

/** A picked photo, or an edited copy of one. Editing it again starts from `original`. */
export type EditableAsset = ImagePickerAsset & {
  edit?: { original: ImagePickerAsset; state: EditState };
};
