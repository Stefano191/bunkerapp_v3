import { Asset } from 'expo-asset';
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { canonicalCountry, countryOfPlace } from '@/domain/countries';

import { FLAG_IMAGES } from './flag-images';

/** The bundled round flag of a country code, if there is one. */
export const flagSource = (code: string | undefined): number | undefined =>
  code ? FLAG_IMAGES[canonicalCountry(code)] : undefined;

/** For the web map, which loads images by address. */
export const flagUri = (source: number) => Asset.fromModule(source).uri;

export function Flag({ code, size = 18 }: { code?: string; size?: number }) {
  const source = flagSource(code);
  if (source === undefined) return null;
  // The name next to it says which country it is.
  return <Image source={source} style={{ width: size, height: size }} accessible={false} />;
}

/** A line of text with the flag of its country in front. */
export function WithFlag({
  code,
  place,
  size = 16,
  children,
}: {
  code?: string;
  /** A text ending in the country's name, used when there is no code. */
  place?: string;
  size?: number;
  children: ReactNode;
}) {
  const country = code ?? (place ? countryOfPlace(place) : undefined);
  if (flagSource(country) === undefined) return children;
  return (
    <View style={styles.row}>
      <Flag code={country} size={size} />
      <View style={styles.text}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  text: { flexShrink: 1 },
});
