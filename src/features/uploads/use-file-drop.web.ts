import type { ImagePickerAsset } from 'expo-image-picker';
import { useEffect, useRef, useState, type RefObject } from 'react';

/** Accepts photos dragged onto the target; returns true while one hovers over it. */
export function useFileDrop(
  target: RefObject<unknown>,
  onDrop: (assets: ImagePickerAsset[]) => void,
): boolean {
  const [over, setOver] = useState(false);
  const drop = useRef(onDrop);
  useEffect(() => {
    drop.current = onDrop;
  });

  useEffect(() => {
    // react-native-web hands out the underlying element.
    const element = target.current as HTMLElement | null;
    if (!element) return;
    const onDragOver = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      setOver(true);
    };
    const onDragLeave = (event: DragEvent) => {
      if (!element.contains(event.relatedTarget as Node | null)) setOver(false);
    };
    const onDropFiles = (event: DragEvent) => {
      event.preventDefault();
      setOver(false);
      const files = [...(event.dataTransfer?.files ?? [])].filter((f) =>
        f.type.startsWith('image/'),
      );
      if (files.length === 0) return;
      drop.current(
        files.map((file) => ({
          uri: URL.createObjectURL(file),
          file,
          fileName: file.name,
          mimeType: file.type,
          width: 0,
          height: 0,
        })),
      );
    };
    element.addEventListener('dragover', onDragOver);
    element.addEventListener('dragleave', onDragLeave);
    element.addEventListener('drop', onDropFiles);
    return () => {
      element.removeEventListener('dragover', onDragOver);
      element.removeEventListener('dragleave', onDragLeave);
      element.removeEventListener('drop', onDropFiles);
    };
  }, [target]);

  return over;
}
