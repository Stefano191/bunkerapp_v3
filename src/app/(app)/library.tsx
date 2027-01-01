import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { StateView } from '@/components/state-view';
import { Tappable } from '@/components/tappable';
import { useAsync } from '@/data/use-async';
import { normalizeText } from '@/domain/filters';
import { formatNumber } from '@/i18n/format';
import { useSession } from '@/state/session';
import { radius, space, TOUCH_TARGET, useTheme } from '@/theme';

const CARD_WIDTH = 240;

export default function LibraryScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { api } = useSession();
  // Measured, as the page may be a popup that is narrower than the window.
  const [width, setWidth] = useState(0);
  const [query, setQuery] = useState('');
  const [series, setSeries] = useState<string | null>(null);
  const types = useAsync(api ? 'types' : null, () => api!.bunkerTypes());

  const all = useMemo(() => (types.status === 'ready' ? types.data : []), [types]);
  const seriesOptions = useMemo(
    () =>
      [...new Set(all.map((type) => type.series).filter((s): s is string => Boolean(s)))].sort(),
    [all],
  );
  const shown = useMemo(() => {
    const term = normalizeText(query.trim());
    return all.filter(
      (type) =>
        (!series || type.series === series) &&
        normalizeText(`${type.name} ${type.purpose ?? ''}`).includes(term),
    );
  }, [all, query, series]);

  if (types.status === 'loading' || types.status === 'idle') {
    return <StateView loading title={t('app.library.loading')} />;
  }
  if (types.status === 'error') {
    return (
      <StateView
        title={t('app.library.failed')}
        message={types.message}
        action={{ label: t('app.common.tryAgain'), onPress: types.retry }}
      />
    );
  }

  // Two columns is the minimum on phones.
  const columns = Math.max(2, Math.floor(Math.min(width, 1280) / CARD_WIDTH));

  return (
    <SafeAreaView
      edges={['left', 'right', 'bottom']}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[styles.screen, { backgroundColor: theme.background }]}>
      <FlatList
        key={columns}
        numColumns={columns}
        data={shown}
        keyExtractor={(type) => type.id}
        columnWrapperStyle={styles.row}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View style={styles.header}>
            <AppText variant="title">{t('app.library.types')}</AppText>
            <TextInput
              accessibilityLabel={t('app.library.searchLabel')}
              placeholder={t('app.library.searchPlaceholder')}
              placeholderTextColor={theme.textMuted}
              value={query}
              onChangeText={setQuery}
              autoCorrect={false}
              style={[
                styles.search,
                { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            />
            <View style={styles.chips}>
              {seriesOptions.map((s) => (
                <Button
                  key={s}
                  pill
                  label={s}
                  selected={series === s}
                  onPress={() => setSeries(series === s ? null : s)}
                />
              ))}
            </View>
            <AppText variant="small" muted>
              {t('app.library.count', {
                shown: formatNumber(shown.length),
                total: formatNumber(all.length),
              })}
            </AppText>
          </View>
        }
        ListEmptyComponent={<StateView title={t('app.library.noMatch')} />}
        renderItem={({ item }) => (
          <Tappable
            accessibilityRole="button"
            accessibilityLabel={[item.name, item.purpose].filter(Boolean).join(', ')}
            onPress={() => router.push({ pathname: '/type/[id]', params: { id: item.id } })}
            style={[
              styles.card,
              {
                maxWidth: `${100 / columns}%`,
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}>
            <View style={styles.thumb}>
              {/* Stays visible when a drawing is missing on the server. */}
              <Icon name="library" color="#b7c4bd" size={36} />
              {item.thumbnailUrl && (
                <Image
                  source={item.thumbnailUrl}
                  contentFit="contain"
                  transition={150}
                  style={StyleSheet.absoluteFill}
                />
              )}
            </View>
            <View style={styles.text}>
              <AppText style={styles.name} numberOfLines={1}>
                {item.name}
              </AppText>
              <AppText variant="small" muted numberOfLines={2}>
                {item.purpose ?? item.series ?? ''}
              </AppText>
            </View>
          </Tappable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space.l, gap: space.m, width: '100%', maxWidth: 1280, alignSelf: 'center' },
  header: { gap: space.m },
  row: { gap: space.m },
  search: {
    minHeight: TOUCH_TARGET,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: space.l,
    fontSize: 16,
    maxWidth: 480,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  card: { flex: 1, borderRadius: radius.l, borderWidth: 1, overflow: 'hidden' },
  // Drawings are scans on white paper, in both colour schemes.
  thumb: {
    aspectRatio: 4 / 3,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { padding: space.m, gap: 2 },
  name: { fontWeight: '700' },
});
