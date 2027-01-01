import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Keyboard,
  KeyboardAvoidingView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { WithFlag } from '@/components/flag';
import { SheetModal } from '@/components/sheet-modal';
import { countActiveFilters, EMPTY_FILTERS } from '@/domain/filters';
import { distanceMetres, formatDistance } from '@/domain/geo';
import { describePlace } from '@/domain/location';
import { PickCard, PickFrame, PinNotices, ShowPin, usePickArea } from '@/features/add-place/pick';
import { PlaceForm, PlaceFormFooter, usePlaceFormTitle } from '@/features/add-place/place-form';
import type { AddPlace } from '@/features/add-place/use-add-place';
import { SelectionDetails } from '@/features/details/location-details';
import { NO_PADDING, type MapStatus } from '@/features/map/map-contract';
import { RoamStartCard } from '@/features/roam/start-card';
import { useExplore } from '@/state/explore';
import { space, useTheme } from '@/theme';

import { BottomSheet, PEEK_HEIGHT, SheetFlatList, SheetScrollView, type Snap } from './bottom-sheet';
import { FilterPanel, QuickFilters } from './filter-panel';
import { ImageryBar } from './imagery-bar';
import { LocationList } from './location-list';
import { ExploreMap, GuideCard, MapNotices, MapTools, MeasureCard } from './map-parts';
import { Movable } from './movable';
import { SearchBar } from './search-bar';
import { SearchSections } from './search-sections';
import { useBackHandler } from './use-back-handler';
import type { ExploreModel } from './use-explore-model';

/** Height of the search field plus the gaps around it, which the open sheet leaves free. */
const SEARCH_AREA = 68;

/** Phone: full-screen map, floating search, thumb-reachable tools and a bottom sheet. */
export function ExploreMobile({ model, add }: { model: ExploreModel; add: AddPlace }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { filters, setFilters, selectedId, select, position, locate } = useExplore();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [snap, setSnap] = useState<Snap>('peek');
  const [height, setHeight] = useState(700);
  const { width } = useWindowDimensions();
  const [mapStatus, setMapStatus] = useState<MapStatus>('loading');
  const [attempt, setAttempt] = useState(0);
  const formTitle = usePlaceFormTitle(add);
  const { selection } = model;
  const picking = add.active && add.stage === 'pick';
  const filling = add.active && !picking;

  const [imagery, setImagery] = useState(false);
  const [topHeight, setTopHeight] = useState(SEARCH_AREA);
  const pickArea = usePickArea(
    picking,
    { width, height },
    insets.top + space.s + topHeight,
  );
  const besideCard = pickArea.side && pickArea.covered && { left: pickArea.covered.left };
  // The list of places stays away until it is asked for.
  const [listOpen, setListOpen] = useState(false);
  // Earlier searches are offered once the search field has been used.
  const [recent, setRecent] = useState(false);
  if (add.active && listOpen) setListOpen(false);

  // A new selection (from the map or elsewhere) lifts the sheet to show it.
  const selectionId = selection?.id ?? null;
  const [shownId, setShownId] = useState(selectionId);
  if (selectionId !== shownId) {
    setShownId(selectionId);
    setSnap(selectionId || listOpen ? 'half' : 'peek');
    if (selectionId) setImagery(false);
  }
  // The form of a new place opens half-way, leaving its pin in view.
  const [wasFilling, setWasFilling] = useState(filling);
  if (filling !== wasFilling) {
    setWasFilling(filling);
    setSnap(filling ? 'half' : 'peek');
  }

  const imageryOpen = imagery && !add.active && snap !== 'full';
  // With no place, form or list to show, the map has the whole screen.
  const browsing = !add.active && !selection;
  const hideSheet = browsing && !listOpen;

  function openImagery() {
    Keyboard.dismiss();
    setListOpen(false);
    setSnap('peek');
    setImagery(true);
  }

  function openList() {
    Keyboard.dismiss();
    setListOpen(true);
    setSnap('half');
    // The list is of places near you, so the position is asked for once.
    if (!model.userPosition && position.status === 'idle') locate({ stay: true });
  }

  function closeList() {
    Keyboard.dismiss();
    setRecent(false);
    setListOpen(false);
    setSnap('peek');
  }

  const { setListShown } = model;
  const listShown = browsing && listOpen;
  useEffect(() => setListShown(listShown), [listShown, setListShown]);

  // Keeps the selected place above the half-open sheet and below the search field.
  const padding = {
    ...NO_PADDING,
    top: insets.top + SEARCH_AREA + 40,
    bottom: Math.round(height * 0.5),
  };

  useBackHandler(() => {
    if (imageryOpen) {
      setImagery(false);
      return true;
    }
    if (add.active) {
      if (filling && snap === 'full') setSnap('half');
      else add.back();
      return true;
    }
    if (selection) {
      if (snap === 'full') setSnap('half');
      else model.close();
    } else if (listOpen) closeList();
    else if (filters.query) setFilters({ ...filters, query: '' });
    else return false;
    return true;
  });

  // The floating controls sit just above the sheet and fade out when it rises high.
  const sheetTop = useSharedValue(height);
  useEffect(() => {
    // Without the sheet they rest at the bottom edge.
    if (hideSheet) sheetTop.set(height);
  }, [hideSheet, height, sheetTop]);
  const controlsStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: sheetTop.value - height }],
    opacity: Math.min(1, Math.max(0, (sheetTop.value - height * 0.3) / (height * 0.15))),
  }));

  const clean = countActiveFilters(filters) === 0 && filters.query === '';

  const header = filling ? (
    <View style={styles.headerRow}>
      <View style={styles.flex}>
        <AppText variant="heading" numberOfLines={1}>
          {formTitle.title}
        </AppText>
        {formTitle.subtitle && (
          <AppText variant="small" muted>
            {formTitle.subtitle}
          </AppText>
        )}
      </View>
      <Button
        label={t('app.common.close')}
        icon="close"
        iconOnly
        pill
        small
        onPress={add.cancel}
      />
    </View>
  ) : selection ? (
    <View style={styles.headerRow}>
      <View style={styles.flex}>
        <AppText variant="heading" numberOfLines={1}>
          {selection.status === 'ready'
            ? selection.location.name
            : ((selection.status === 'loading' && selection.preview?.title) ||
              t('app.explore.loadingPlace'))}
        </AppText>
        <WithFlag
          size={14}
          place={
            selection.status === 'ready'
              ? selection.location.country
              : selection.status === 'loading'
                ? selection.preview?.subtitle
                : undefined
          }>
          <AppText variant="small" muted numberOfLines={1}>
            {selection.status === 'loading' && selection.preview?.subtitle}
            {selection.status === 'ready' &&
              [
                describePlace(selection.location, t),
                model.userPosition &&
                  formatDistance(
                    distanceMetres(model.userPosition, selection.location.coordinates),
                  ),
              ]
                .filter(Boolean)
                .join(' · ')}
          </AppText>
        </WithFlag>
      </View>
      <Button
        label={t('app.common.close')}
        icon="close"
        iconOnly
        pill
        small
        onPress={model.close}
      />
    </View>
  ) : (
    <View style={styles.headerRow}>
      <View style={styles.flex}>
        <AppText variant="heading" numberOfLines={1} accessibilityLiveRegion="polite">
          {model.listTitle}
        </AppText>
      </View>
      <Button label={t('app.explore.showMap')} icon="map" iconOnly pill small onPress={closeList} />
    </View>
  );

  return (
    <View
      style={[styles.screen, { backgroundColor: theme.background }]}
      onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>
      {/* The map ends at the collapsed sheet. Opening the list leaves the map's size,
          and so the places listed, as they are. While the pin is placed the card
          lies over it, so that a card that grows does not move the map. */}
      <View style={[styles.map, (browsing || picking) && styles.mapFull]}>
        <ExploreMap
          model={model}
          add={add}
          attempt={attempt}
          selectionPadding={padding}
          covered={pickArea.covered}
          onStatusChange={setMapStatus}
        />
      </View>

      {/* Keeps the status bar readable over satellite imagery. */}
      <View
        style={[
          styles.statusScrim,
          {
            height: insets.top + space.l,
            experimental_backgroundImage: `linear-gradient(to bottom, ${theme.glass}, transparent)`,
          },
        ]}
      />

      <View
        style={[styles.top, { top: insets.top + space.s }, besideCard]}
        onLayout={(event) => setTopHeight(event.nativeEvent.layout.height)}>
        {!add.active && (
          <>
            <View style={styles.inset}>
              <SearchBar
                filters={filters}
                onChange={(next) => {
                  if (next.query && (!filters.query || !listOpen)) {
                    setImagery(false);
                    setListOpen(true);
                    setSnap('full');
                  }
                  setFilters(next);
                }}
                filtersOpen={filtersOpen}
                onToggleFilters={() => {
                  Keyboard.dismiss();
                  setFiltersOpen(true);
                }}
                onFocus={() => {
                  setImagery(false);
                  setRecent(true);
                  setListOpen(true);
                  setSnap('full');
                }}
                onSubmit={model.rememberSearch}
              />
            </View>
            {snap !== 'full' && (
              <QuickFilters filters={filters} onChange={setFilters} />
            )}
          </>
        )}
        <View style={styles.inset}>
          <MapNotices
            model={model}
            mapStatus={mapStatus}
            onRetryMap={() => {
              setMapStatus('loading');
              setAttempt((n) => n + 1);
            }}
            selectionPadding={padding}
          />
          {picking && <PinNotices add={add} />}
        </View>
      </View>

      {!add.active && !imageryOpen && (
        <Animated.View
          style={[styles.controls, { bottom: space.m }, controlsStyle]}
          pointerEvents={snap === 'full' ? 'none' : 'box-none'}>
          <View style={styles.tools}>
            <MapTools
              vertical
              // The open list closes itself, and the shorter column stays clear of the top.
              list={hideSheet ? { label: model.listTitle, onPress: openList } : undefined}
              layers={{ open: false, onPress: openImagery }}
            />
          </View>
          <GuideCard />
          <MeasureCard />
          {hideSheet && <RoamStartCard />}
        </Animated.View>
      )}

      {picking ? (
        <>
          <ShowPin add={add} covered={pickArea.covered} />
          <PickFrame side={pickArea.side} onLayout={pickArea.onCardLayout}>
            <PickCard add={add} onConfirm={() => add.confirm(padding)} />
          </PickFrame>
        </>
      ) : hideSheet ? null : (
        <BottomSheet
          snap={snap}
          onSnapChange={(next) => {
            Keyboard.dismiss();
            // Pulling the list all the way down puts it away.
            if (next === 'peek' && browsing) setListOpen(false);
            setSnap(next);
          }}
          topInset={insets.top + (filling ? space.s : SEARCH_AREA)}
          animatedPosition={sheetTop}
          header={header}>
          {filling ? (
            <SheetScrollView
              contentContainerStyle={styles.form}
              keyboardShouldPersistTaps="handled">
              <PlaceForm
                add={add}
                onInputFocus={() => setSnap('full')}
                onViewCreated={(id) => {
                  add.discard();
                  select(id);
                }}
              />
            </SheetScrollView>
          ) : selection ? (
            <SelectionDetails
              key={selection.id}
              selection={selection}
              hideHeader
              ScrollComponent={SheetScrollView}
            />
          ) : (
            <LocationList
              items={model.items}
              userPosition={model.userPosition}
              selectedId={selectedId}
              onSelect={(item) => {
                Keyboard.dismiss();
                setRecent(false);
                setSnap('half');
                model.openFromList(item, padding);
              }}
              empty={model.listEmpty}
              ListComponent={SheetFlatList}
              header={
                <SearchSections
                  model={model}
                  query={filters.query}
                  recent={recent}
                  onRecent={(query) => setFilters({ ...filters, query })}
                  onAddress={(address) => {
                    Keyboard.dismiss();
                    setRecent(false);
                    setSnap('half');
                    model.openAddress(address, padding);
                  }}
                />
              }
            />
          )}
        </BottomSheet>
      )}

      {imageryOpen && (
        <Movable
          area={{ width, height }}
          obstacles={[
            // The search field, filter chips and notices, and the sheet when it shows a place.
            { x: 0, y: 0, width, height: insets.top + space.s + topHeight },
            ...(selection ? [{ x: 0, y: height - PEEK_HEIGHT, width, height: PEEK_HEIGHT }] : []),
          ]}
          fallback={(box) => ({
            x: (width - box.width) / 2,
            y: height - box.height - (selection ? PEEK_HEIGHT : 0) - space.m,
          })}>
          {(handle) => (
            <ImageryBar
              handle={handle}
              // Leaves part of the map in view above the card.
              maxHeight={Math.round(height * 0.66)}
              onCollapse={() => setImagery(false)}
            />
          )}
        </Movable>
      )}

      {/* Above the sheet and the keyboard, so that next stays in reach. */}
      {filling && add.stage !== 'done' && (
        <KeyboardAvoidingView behavior="padding" style={styles.footerArea}>
          <View
            style={[styles.footer, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <PlaceFormFooter add={add} />
          </View>
        </KeyboardAvoidingView>
      )}

      <SheetModal
        visible={filtersOpen}
        title={t('app.explore.filters')}
        onClose={() => setFiltersOpen(false)}
        footer={
          <>
            <Button
              label={t('app.explore.resetFilters')}
              pill
              disabled={clean}
              onPress={() => setFilters(EMPTY_FILTERS)}
            />
            <Button
              label={t('app.explore.showResults')}
              pill
              variant="primary"
              onPress={() => setFiltersOpen(false)}
              style={styles.flex}
            />
          </>
        }>
        <FilterPanel filters={filters} onChange={setFilters} embedded />
      </SheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: 'hidden' },
  map: { position: 'absolute', top: 0, left: 0, right: 0, bottom: PEEK_HEIGHT - space.l },
  mapFull: { bottom: 0 },
  statusScrim: { position: 'absolute', top: 0, left: 0, right: 0, pointerEvents: 'none' },
  flex: { flex: 1 },
  top: { position: 'absolute', left: 0, right: 0, gap: space.s, pointerEvents: 'box-none' },
  inset: { paddingHorizontal: space.m, gap: space.s, pointerEvents: 'box-none' },
  // Anchored to the bottom edge and moved up with the sheet.
  controls: {
    position: 'absolute',
    left: space.m,
    right: space.m,
    gap: space.s,
  },
  tools: { alignItems: 'flex-end', pointerEvents: 'box-none' },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  form: { paddingHorizontal: space.l, paddingTop: space.xs, paddingBottom: 110 },
  footerArea: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'flex-end',
    pointerEvents: 'box-none',
  },
  footer: {
    flexDirection: 'row',
    gap: space.s,
    padding: space.m,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
