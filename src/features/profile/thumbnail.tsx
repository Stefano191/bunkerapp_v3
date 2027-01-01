import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { radius, useTheme } from '@/theme';

type Props = {
  uri?: string;
  size: number;
  round?: boolean;
  fallback?: IconName;
};

/** A server picture, with an icon when there is none or it cannot be loaded. */
export function Thumbnail({ uri, size, round, fallback = 'photo' }: Props) {
  const theme = useTheme();
  const [failed, setFailed] = useState<string>();
  const frame = {
    width: size,
    height: size,
    borderRadius: round ? size / 2 : radius.s,
    backgroundColor: theme.surfaceMuted,
  };
  return (
    <View style={[styles.frame, frame]}>
      {uri && failed !== uri ? (
        <Image
          source={{ uri }}
          style={styles.image}
          contentFit="cover"
          recyclingKey={uri}
          onError={() => setFailed(uri)}
        />
      ) : (
        <Icon name={fallback} color={theme.textMuted} size={size / 2} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
});
