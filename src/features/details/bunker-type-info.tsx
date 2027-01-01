import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Tappable } from '@/components/tappable';
import type { BunkerType } from '@/domain/bunker-type';
import { usePhotoViewer } from '@/features/photos/viewer';
import { radius, space, useTheme } from '@/theme';

/** Drawing and specifications of a standard design. */
export function BunkerTypeInfo({ type }: { type: BunkerType }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const specs: [string, string | number | undefined][] = [
    [t('app.bunker.series'), type.series],
    [t('app.bunker.function'), type.purpose],
    [t('app.bunker.designation'), type.originalName],
    [t('app.bunker.crew'), type.crew],
    [t('app.bunker.rooms'), type.rooms],
    [t('app.bunker.wall'), type.wallStrength],
    [t('app.bunker.concrete'), type.concrete],
    [t('app.bunker.numberBuilt'), type.numberBuilt],
    [t('app.bunker.builtFrom'), type.builtFrom],
    [t('app.bunker.builtIn'), type.builtIn],
    [t('app.bunker.knownSites'), type.knownSites],
    [t('app.bunker.demolished'), type.demolishedSites],
  ];
  const [show, viewer] = usePhotoViewer();

  return (
    <View style={styles.container}>
      {type.drawingUrl && (
        <Tappable
          accessibilityRole="button"
          accessibilityLabel={t('app.viewer.open')}
          onPress={() =>
            show([
              {
                key: type.id,
                uri: type.drawingUrl!,
                caption: type.name,
                detail: type.series,
                paper: true,
              },
            ])
          }
          pressScale={0.98}
          style={styles.sheet}>
          <Image
            source={type.drawingUrl}
            accessibilityLabel={t('app.bunker.drawingOf', { name: type.name })}
            contentFit="contain"
            transition={150}
            style={styles.drawing}
          />
        </Tappable>
      )}
      {viewer}
      {specs
        .filter(([, value]) => value !== undefined && value !== '')
        .map(([label, value]) => (
          <View key={label} style={[styles.row, { borderBottomColor: theme.border }]}>
            <AppText variant="small" muted style={styles.label}>
              {label}
            </AppText>
            <AppText variant="small" style={styles.value}>
              {value}
            </AppText>
          </View>
        ))}
      {type.description && <AppText>{type.description}</AppText>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: space.s },
  // Drawings are scans on white paper, in both colour schemes.
  sheet: { backgroundColor: '#ffffff', borderRadius: radius.m, padding: space.s },
  drawing: { width: '100%', aspectRatio: 4 / 3 },
  row: {
    flexDirection: 'row',
    gap: space.m,
    paddingBottom: space.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  label: { width: 130 },
  value: { flex: 1, fontWeight: '600' },
});
