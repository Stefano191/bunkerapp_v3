/** Reading a picked photo into Skia and writing the edited one, on devices. */
import { Skia, FilterMode, MipmapMode, type SkImage } from '@shopify/react-native-skia';
import { File, Paths } from 'expo-file-system';

import type { EditableAsset } from '../types';
import { neutralizeOrientation, ORIENTATIONS } from './exif';
import { frameSize, type Orientation } from './geometry';
import { MAX_EDGE } from './limits';

/** A decoded copy the right way up, no larger than the editor works with. */
function upright(image: SkImage, { flip, turns }: Orientation): SkImage {
  const source = { width: image.width(), height: image.height() };
  const frame = frameSize(source, turns);
  const scale = Math.min(1, MAX_EDGE / Math.max(frame.width, frame.height));
  const width = Math.max(1, Math.round(frame.width * scale));
  const height = Math.max(1, Math.round(frame.height * scale));
  const surface = Skia.Surface.Make(width, height);
  if (!surface) throw new Error('No drawing surface');
  const canvas = surface.getCanvas();
  canvas.drawColor(Skia.Color('#ffffff'));
  canvas.translate(width / 2, height / 2);
  canvas.scale(width / frame.width, height / frame.height);
  canvas.rotate(turns * 90, 0, 0);
  canvas.scale(flip ? -1 : 1, 1);
  canvas.translate(-source.width / 2, -source.height / 2);
  const all = Skia.XYWHRect(0, 0, source.width, source.height);
  canvas.drawImageRectOptions(image, all, all, FilterMode.Linear, MipmapMode.Linear);
  surface.flush();
  const result = surface.makeImageSnapshot();
  surface.dispose();
  return result;
}

export async function loadPhoto(asset: EditableAsset): Promise<SkImage> {
  const { bytes, orientation } = neutralizeOrientation(await new File(asset.uri).bytes());
  const encoded = Skia.Image.MakeImageFromEncoded(Skia.Data.fromBytes(bytes));
  if (!encoded) throw new Error('The photo could not be read');
  const image = upright(encoded, ORIENTATIONS[orientation]);
  encoded.dispose();
  return image;
}

let saved = 0;

export async function savePhoto(bytes: Uint8Array): Promise<{ uri: string; file?: globalThis.File }> {
  const file = new File(Paths.cache, `edited-${Date.now()}-${saved++}.jpg`);
  file.create({ overwrite: true });
  await file.write(bytes);
  return { uri: file.uri };
}
