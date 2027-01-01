import type { RefObject } from 'react';

import type { EditableAsset } from '../types';

export type EditorOptions = {
  /** A circular crop with a fixed square shape, for profile pictures. */
  round?: boolean;
  /** Longest side of the exported file. */
  maxLongEdge?: number;
  /** Widest the exported file may be. */
  maxWidth?: number;
};

export type PhotoEditorProps = {
  asset: EditableAsset;
  options?: EditorOptions;
  onCancel: () => void;
  onApply: (asset: EditableAsset) => void;
};

export type EditorProps = PhotoEditorProps & {
  /** Set by the editor, so the back button and Escape can ask before dropping changes. */
  backRef: RefObject<(() => void) | null>;
};
