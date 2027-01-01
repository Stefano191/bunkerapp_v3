import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Banner } from '@/components/banner';
import { fromLiveId } from '@/data/remote/mappers';
import type { HistoricalLocation } from '@/domain/location';
import { openDirections } from '@/services/external-navigation';
import { tick } from '@/services/haptics';
import { useExplore } from '@/state/explore';
import { useUserData } from '@/state/user-data';
import { space } from '@/theme';

import { ActionTile } from './action-tile';
import { ContributionActions } from './contribution-actions';
import { useVisitedSync } from './visited-sync';

const NATIVE = Platform.OS !== 'web';

/** Favourite, visited and navigation actions, used by the sheet and details. */
export function LocationActions({ location }: { location: HistoricalLocation }) {
  const { t } = useTranslation();
  const { records, ready, toggleFavourite, toggleVisited } = useUserData();
  const { guide } = useExplore();
  const [failed, setFailed] = useState<string | null>(null);
  const liveId = fromLiveId(location.id);
  const visitedSync = useVisitedSync(liveId);
  const record = records[location.id];
  const guiding = guide.target?.id === location.id;
  // The place whose visit is waiting for confirmation.
  const [confirming, setConfirming] = useState<string | null>(null);
  const summary = {
    name: location.name,
    // An unknown place is left empty, so it can be named in whatever language is chosen.
    place: [location.locality, location.country].filter(Boolean).join(', '),
    ...location.coordinates,
  };

  function setVisit(visited: boolean) {
    setConfirming(null);
    tick(visited ? 'success' : 'toggle');
    toggleVisited(location.id, summary);
    visitedSync.changed(visited);
  }

  return (
    <View style={styles.container}>
      <View style={styles.tiles}>
        {/* Phones navigate turn by turn; browsers hand over to a maps service. */}
        {NATIVE && (
          <ActionTile
            label={t('app.actions.navigate')}
            icon="navigate"
            primary
            onPress={() => {
              tick();
              guide.stop();
              router.push({
                pathname: '/navigate',
                params: {
                  id: location.id,
                  name: location.name,
                  lat: String(location.coordinates.latitude),
                  lng: String(location.coordinates.longitude),
                },
              } as unknown as Href);
            }}
          />
        )}
        <ActionTile
          label={t(NATIVE ? 'app.actions.mapsApp' : 'app.actions.directions')}
          icon="directions"
          primary={!NATIVE}
          onPress={() => {
            setFailed(null);
            openDirections(location.coordinates, location.name).catch(() =>
              setFailed(location.id),
            );
          }}
        />
        {!NATIVE && (
          <ActionTile
            label={t(guiding ? 'app.actions.stopGuiding' : 'app.actions.guideMe')}
            icon="guide"
            selected={guiding}
            onPress={() => {
              tick();
              if (guiding) return guide.stop();
              guide.start({
                id: location.id,
                name: location.name,
                coordinates: location.coordinates,
              });
              // The map shows the way.
              router.dismissTo('/');
            }}
          />
        )}
        <ActionTile
          label={t('app.actions.visited')}
          icon="visited"
          selected={Boolean(record?.visitedAt)}
          disabled={!ready}
          onPress={() => {
            const visited = !record?.visitedAt;
            if (visited && visitedSync.writesToAccount) setConfirming(location.id);
            else setVisit(visited);
          }}
        />
        <ActionTile
          label={t('app.actions.favourite')}
          icon="favourite"
          selected={Boolean(record?.favourite)}
          disabled={!ready}
          onPress={() => {
            tick();
            toggleFavourite(location.id, summary);
          }}
        />
      </View>
      {confirming === location.id && (
        <Banner
          message={t('app.actions.confirmVisit')}
          action={{ label: t('app.actions.addVisit'), onPress: () => setVisit(true) }}
          onDismiss={() => setConfirming(null)}
        />
      )}
      {visitedSync.status}
      {liveId !== null && <ContributionActions locationId={location.id} />}
      {failed === location.id && (
        <AppText variant="small" accessibilityLiveRegion="polite">
          {t('app.actions.noDirections')}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: space.m },
  tiles: { flexDirection: 'row', justifyContent: 'space-between' },
});
