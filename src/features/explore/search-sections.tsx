/** What stands above the places: recent searches, found addresses, or near what. */
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Icon, type IconName } from '@/components/icon';
import { Segments } from '@/components/segments';
import { Tappable } from '@/components/tappable';
import type { Address } from '@/services/geocoding';
import { radius, space, useTheme } from '@/theme';

import type { ExploreModel } from './use-explore-model';

const HISTORY_SHOWN = 5;

export function SearchSections({
  model,
  query,
  recent,
  onRecent,
  onAddress,
}: {
  model: ExploreModel;
  query: string;
  /** The search field was just used, so earlier searches are offered. */
  recent: boolean;
  onRecent: (query: string) => void;
  onAddress: (address: Address) => void;
}) {
  const { t } = useTranslation();
  const history = recent && query === '' ? model.history.slice(0, HISTORY_SHOWN) : [];

  return (
    <View style={styles.sections}>
      {history.length > 0 && (
        <View>
          <View style={styles.heading}>
            <Heading>{t('app.list.recent')}</Heading>
            <Button
              label={t('app.list.clearRecent')}
              variant="ghost"
              pill
              small
              onPress={model.clearHistory}
            />
          </View>
          {history.map((entry) => (
            <View key={entry} style={styles.heading}>
              <Row icon="recent" title={entry} onPress={() => onRecent(entry)} />
              <Button
                label={t('app.list.forget', { query: entry })}
                icon="close"
                iconOnly
                variant="ghost"
                pill
                small
                onPress={() => model.forgetSearch(entry)}
              />
            </View>
          ))}
        </View>
      )}

      {model.addresses.length > 0 && (
        <View>
          <Heading>{t('app.list.addresses')}</Heading>
          {model.addresses.map((address) => (
            <View key={address.id} style={styles.heading}>
              <Row
                icon="pin"
                title={address.name}
                detail={address.detail}
                onPress={() => onAddress(address)}
              />
            </View>
          ))}
          {model.items.length > 0 && <Heading>{t('app.list.places')}</Heading>}
        </View>
      )}

      {model.nearTo && (
        <Segments
          options={[
            { value: 'me', label: t('app.list.nearMe'), icon: 'locate' },
            { value: 'map', label: t('app.list.nearMap'), icon: 'map' },
          ]}
          selected={model.nearTo}
          onSelect={model.setNearTo}
        />
      )}
    </View>
  );
}

function Heading({ children }: { children: string }) {
  return (
    <AppText variant="small" muted style={styles.title}>
      {children}
    </AppText>
  );
}

function Row({
  icon,
  title,
  detail,
  onPress,
}: {
  icon: IconName;
  title: string;
  detail?: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={[title, detail].filter(Boolean).join(', ')}
      onPress={onPress}
      pressScale={0.99}
      style={styles.row}>
      <View style={[styles.icon, { backgroundColor: theme.surfaceMuted }]}>
        <Icon name={icon} color={theme.accent} size={18} />
      </View>
      <View style={styles.text}>
        <AppText numberOfLines={1}>{title}</AppText>
        {detail ? (
          <AppText variant="small" muted numberOfLines={1}>
            {detail}
          </AppText>
        ) : null}
      </View>
    </Tappable>
  );
}

const styles = StyleSheet.create({
  sections: { gap: space.s },
  heading: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, fontWeight: '700', paddingHorizontal: space.m, paddingVertical: space.xs },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    minHeight: 48,
    paddingHorizontal: space.m,
    borderRadius: radius.m,
    overflow: 'hidden',
  },
  icon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1 },
});
