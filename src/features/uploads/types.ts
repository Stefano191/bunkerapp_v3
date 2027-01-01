import type { EditableAsset } from '@/features/photos/types';

export type UploadItem = {
  key: number;
  /** The photo as it will be sent, edited or not. */
  asset: EditableAsset;
  /** `staged` photos are still only on this device. */
  status: 'staged' | 'queued' | 'uploading' | 'uploaded' | 'failed';
  /** Server copy, present once uploaded. */
  url?: string;
  busy?: 'deleting';
  error?: string;
};
