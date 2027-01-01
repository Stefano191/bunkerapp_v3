import { Image } from 'expo-image';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type DimensionValue } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { Tappable } from '@/components/tappable';
import type { ListItem } from '@/features/explore/use-explore-model';
import { usePhotoViewer } from '@/features/photos/viewer';
import { radius, space, useTheme } from '@/theme';

/** Shown the moment a place is picked, from what the map already knows, while details load. */
export function LocationPreview({ preview }: { preview: ListItem }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [show, viewer] = usePhotoViewer();
  const opacity = useSharedValue(1);
  useEffect(() => {
    opacity.set(withRepeat(withTiming(0.45, { duration: 650 }), -1, true));
  }, [opacity]);
  const pulse = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  const bar = (width: DimensionValue, height = 14) => (
    <View style={[styles.bar, { width, height, backgroundColor: theme.surfaceMuted }]} />
  );
  const { thumbnail } = preview;
  const marker = (
    <View style={[styles.marker, { backgroundColor: preview.color }]}>
      {thumbnail ? (
        <Image
          source={thumbnail}
          cachePolicy="memory-disk"
          contentFit="cover"
          style={styles.photo}
        />
      ) : (
        <Icon name="pin" color="#ffffff" size={28} />
      )}
    </View>
  );

  return (
    <View style={styles.container} accessibilityLabel={t('app.place.loading')} aria-busy>
      <View style={styles.row}>
        {/* Drawings, shown for places without a photo, are not worth enlarging. */}
        {thumbnail && !thumbnail.includes('/tekeningen/') ? (
          <Tappable
            accessibilityRole="button"
            accessibilityLabel={`${t('app.viewer.open')}: ${preview.title}`}
            onPress={() => show([{ key: thumbnail, uri: thumbnail, caption: preview.title }])}
            style={styles.enlarge}>
            {marker}
          </Tappable>
        ) : (
          marker
        )}
        {viewer}
        <Animated.View style={[styles.lines, pulse]}>
          {bar('80%')}
          {bar('55%')}
        </Animated.View>
      </View>
      <Animated.View style={[styles.lines, pulse]}>
        {bar('100%', 150)}
        {bar('92%')}
        {bar('70%')}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: space.l },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  marker: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  photo: { width: 66, height: 66, borderRadius: 33 },
  enlarge: { borderRadius: 36 },
  lines: { flex: 1, gap: space.s },
  bar: { borderRadius: radius.s },
});
