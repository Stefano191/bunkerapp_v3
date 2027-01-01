import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Tappable } from '@/components/tappable';
import { usePhotoViewer } from '@/features/photos/viewer';
import { space, useTheme } from '@/theme';

type Props = {
  name: string;
  detail?: string;
  picture?: string;
  /** Position in a ranking, and the score shown at the end of the row. */
  rank?: number;
  score?: number;
};

export function Person({ name, detail, picture, rank, score }: Props) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [show, viewer] = usePhotoViewer();
  const avatar = (
    <View style={[styles.avatar, { backgroundColor: theme.surfaceMuted }]}>
      <AppText style={styles.initial}>{name.trim().charAt(0).toUpperCase()}</AppText>
      {picture && <Image source={picture} contentFit="cover" style={StyleSheet.absoluteFill} />}
    </View>
  );
  return (
    <View style={styles.row}>
      {rank !== undefined && (
        <AppText variant="small" muted style={styles.rank}>
          {rank}.
        </AppText>
      )}
      {picture ? (
        <Tappable
          accessibilityRole="button"
          accessibilityLabel={`${t('app.viewer.open')}: ${name}`}
          onPress={() => show([{ key: picture, uri: picture, caption: name, detail }])}
          style={styles.avatarButton}>
          {avatar}
        </Tappable>
      ) : (
        avatar
      )}
      {viewer}
      <View style={styles.text}>
        <AppText style={styles.name}>{name}</AppText>
        {detail && (
          <AppText variant="small" muted>
            {detail}
          </AppText>
        )}
      </View>
      {score !== undefined && <AppText>{score}</AppText>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  rank: { minWidth: 24, textAlign: 'right' },
  avatarButton: { borderRadius: 22 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: { fontWeight: '700' },
  text: { flex: 1 },
  name: { fontWeight: '600' },
});
