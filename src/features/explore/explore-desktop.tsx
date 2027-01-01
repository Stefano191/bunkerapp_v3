import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';

import { AppText } from '@/components/app-text';
import { describePlace } from '@/domain/location';
import { PickCard, PickFrame, PinNotices, ShowPin, usePickArea } from '@/features/add-place/pick';
import { PlaceForm, PlaceFormFooter, usePlaceFormTitle } from '@/features/add-place/place-form';
import type { AddPlace } from '@/features/add-place/use-add-place';
import { SelectionDetails } from '@/features/details/location-details';
import { NO_PADDING, type MapStatus } from '@/features/map/map-contract';
import { RoamStartCard } from '@/features/roam/start-card';
import { Dock, dockLayout, PANEL_HEADER, type PanelSpec } from '@/features/panels/dock';
import { placePanels, type PanelId } from '@/features/panels/panel-layout';
import { usePanelLayout } from '@/features/panels/use-panel-layout';
import { useExplore } from '@/state/explore';
import { space, useTheme } from '@/theme';

import { FilterPanel } from './filter-panel';
import { LocationList } from './location-list';
import {
  ExploreMap,
  GuideCard,
  MapNotices,
  MapTools,
  MeasureCard,
  ZoomControls,
} from './map-parts';
import { CARD_WIDTH, ImageryBar } from './imagery-bar';
import { Movable } from './movable';
import { CARD_GAP } from './place-card';
import { SearchBar } from './search-bar';
import { SearchSections } from './search-sections';
import type { ExploreModel } from './use-explore-model';

const LIST_WIDTH = 380;
const DETAILS_WIDTH = 420;
const PICK_WIDTH = 440;
const GAP = space.l;
/** Below this much free map between the panels, the tools stack in a column. */
const ROW_TOOLS_WIDTH = 760;

type SearchInput = ComponentRef<typeof TextInput>;

/** "/" focuses the search field and Escape steps back, as on desktop map sites. */
function useShortcuts(search: RefObject<SearchInput | null>, onEscape: () => void) {
  const escape = useRef(onEscape);
  useEffect(() => {
    escape.current = onEscape;
  });
  // While a popup is open over the map, the keys belong to the popup.
  const focused = useIsFocused();
  useEffect(() => {
    if (typeof document === 'undefined' || !focused) return;
    function onKeyDown(event: KeyboardEvent) {
      const typing = /^(INPUT|TEXTAREA)$/.test((event.target as HTMLElement).tagName);
      if (event.key === '/' && !typing) {
        event.preventDefault();
        search.current?.focus();
      } else if (event.key === 'Escape') {
        if (typing) (event.target as HTMLElement).blur();
        else escape.current();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [search, focused]);
}

/** Desktop: a full-bleed map with panels that can be collapsed and moved around. */
export function ExploreDesktop({ model, add }: { model: ExploreModel; add: AddPlace }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const { filters, setFilters, selectedId, setMeasure, select } = useExplore();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mapStatus, setMapStatus] = useState<MapStatus>('loading');
  const [attempt, setAttempt] = useState(0);
  const [size, setSize] = useState({ width: 1200, height: 800 });
  const search = useRef<SearchInput>(null);
  const controls = usePanelLayout();
  const formTitle = usePlaceFormTitle(add);
  const { selection } = model;
  const picking = add.active && add.stage === 'pick';
  // The selector starts open; using it puts the list of places away.
  const [imagery, setImagery] = useState(true);
  const [listAway, setListAway] = useState(false);
  // Earlier searches are offered once the search field has been used.
  const [recent, setRecent] = useState(false);
  const [toolsSize, setToolsSize] = useState({ width: 0, height: 0 });
  const [zoomSize, setZoomSize] = useState({ width: 0, height: 0 });
  const [noticesSize, setNoticesSize] = useState({ width: 0, height: 0 });
  const pickArea = usePickArea(
    picking,
    size,
    noticesSize.height > 0 ? GAP + noticesSize.height : 0,
  );
  const [panelHeights, setPanelHeights] = useState<Partial<Record<PanelId, number>>>({});
  // Closed for as long as a popup leaves no room for it.
  const [setAside, setSetAside] = useState(false);
  const popup = add.active && !picking ? 'add' : selection ? 'details' : null;
  const [shownPopup, setShownPopup] = useState<typeof popup>(null);

  /** `expanded`: the selector now shows more than the plain map. */
  function showList(expanded: boolean) {
    setListAway(expanded);
    if (expanded) setFiltersOpen(false);
  }

  function showImagery(open: boolean) {
    setImagery(open);
    setSetAside(false);
    showList(open);
  }

  useShortcuts(search, () => {
    if (add.active) add.back();
    else if (filtersOpen) setFiltersOpen(false);
    else {
      model.close();
      setMeasure(() => null);
    }
  });

  /** Keeps a place clear of the panels that will be open beside it. */
  const paddingFor = (widths: Parameters<typeof placePanels>[1]) => {
    const { left, right } = placePanels(controls.layout, widths, size.width, GAP);
    return { ...NO_PADDING, left, right };
  };
  // Narrow windows shrink the panels, so that two of them never overlap.
  const fit = Math.min(1, (size.width - GAP * 4) / (LIST_WIDTH + DETAILS_WIDTH));
  const listWidth = Math.round(LIST_WIDTH * fit);
  const detailsWidth = Math.round(DETAILS_WIDTH * fit);
  const selectionPadding = paddingFor({ list: listWidth, details: detailsWidth });

  const { setListShown } = model;
  const listShown = !add.active && !listAway && !filtersOpen && !controls.layout.collapsed.list;
  useEffect(() => setListShown(listShown), [listShown, setListShown]);

  const panels: PanelSpec[] = [];
  if (!add.active) {
    panels.push({
      id: 'list',
      width: listWidth,
      title: 'Historical War Tracker',
      tuckedAway: listAway,
      onExpand: () => setListAway(false),
      pinned: (
        <View style={styles.header}>
          <SearchBar
            filters={filters}
            onChange={setFilters}
            filtersOpen={filtersOpen}
            onToggleFilters={() => {
              setListAway(false);
              controls.setCollapsed('list', false);
              setFiltersOpen(!filtersOpen);
            }}
            inputRef={search}
            shortcut="/"
            onFocus={() => {
              setRecent(true);
              setListAway(false);
              setFiltersOpen(false);
              controls.setCollapsed('list', false);
            }}
            onSubmit={model.rememberSearch}
          />
          {!filtersOpen && !listAway && (
            <AppText variant="small" muted accessibilityLiveRegion="polite">
              {model.listTitle}
            </AppText>
          )}
        </View>
      ),
      body: filtersOpen ? (
        <FilterPanel filters={filters} onChange={setFilters} />
      ) : (
        <LocationList
          fit
          items={model.items}
          userPosition={model.userPosition}
          selectedId={selectedId}
          onSelect={(item) => {
            setRecent(false);
            model.openFromList(item, selectionPadding);
          }}
          empty={model.listEmpty}
          header={
            <SearchSections
              model={model}
              query={filters.query}
              recent={recent}
              onRecent={(query) => setFilters({ ...filters, query })}
              onAddress={(address) => {
                setRecent(false);
                model.openAddress(address, paddingFor({ list: listWidth }));
              }}
            />
          }
        />
      ),
    });
  }
  if (!add.active && selection) {
    const location = selection.status === 'ready' ? selection.location : null;
    const preview = selection.status === 'loading' ? selection.preview : undefined;
    panels.push({
      id: 'details',
      width: detailsWidth,
      title: location?.name ?? preview?.title ?? t('app.explore.loadingPlace'),
      subtitle: location ? describePlace(location, t) : preview?.subtitle,
      onClose: model.close,
      body: <SelectionDetails key={selection.id} selection={selection} hideHeader fit />,
    });
  }
  if (add.active && !picking) {
    panels.push({
      id: 'add',
      width: DETAILS_WIDTH,
      ...formTitle,
      onClose: add.cancel,
      body: (
        <ScrollView
          style={styles.fit}
          contentContainerStyle={styles.form}
          keyboardShouldPersistTaps="handled">
          <PlaceForm
            add={add}
            onViewCreated={(id) => {
              add.discard();
              select(id);
            }}
          />
        </ScrollView>
      ),
      footer: add.stage !== 'done' && <PlaceFormFooter add={add} />,
    });
  }
  const dock = dockLayout(panels, controls, size.width);
  const clearOfPanels = { left: dock.left + GAP, right: dock.right + GAP };
  const stackTools = size.width - clearOfPanels.left - clearOfPanels.right < ROW_TOOLS_WIDTH;

  // A new popup takes its place; the card closes if there is nowhere left beside it.
  if (popup !== shownPopup) {
    setShownPopup(popup);
    const room = size.width - clearOfPanels.left - clearOfPanels.right;
    setSetAside(popup !== null && room < CARD_WIDTH + CARD_GAP * 2);
  }

  // The imagery card moves aside for all of these.
  const toolsLeft = size.width - clearOfPanels.right - toolsSize.width;
  const obstacles = [
    ...dock.placements.map(({ id, left, width }) => ({
      x: left,
      y: GAP,
      width,
      height: panelHeights[id] ?? PANEL_HEADER,
    })),
    ...(noticesSize.height > 0 ? [{ x: clearOfPanels.left, y: GAP, ...noticesSize }] : []),
    ...(add.active ? [] : [{ x: toolsLeft, y: GAP, ...toolsSize }]),
    {
      x: size.width - clearOfPanels.right - zoomSize.width,
      y: size.height - GAP - zoomSize.height,
      ...zoomSize,
    },
  ];

  return (
    <View
      style={[styles.screen, { backgroundColor: theme.background }]}
      onLayout={({ nativeEvent: { layout } }) => setSize(layout)}>
      <ExploreMap
        model={model}
        add={add}
        attempt={attempt}
        selectionPadding={selectionPadding}
        covered={pickArea.covered}
        onStatusChange={setMapStatus}
      />

      <View
        style={[
          styles.notices,
          clearOfPanels,
          pickArea.side && pickArea.covered && { left: pickArea.covered.left },
        ]}
        onLayout={({ nativeEvent: { layout } }) => setNoticesSize(layout)}>
        <MapNotices
          model={model}
          mapStatus={mapStatus}
          onRetryMap={() => {
            setMapStatus('loading');
            setAttempt((n) => n + 1);
          }}
          selectionPadding={selectionPadding}
        />
        {picking && <PinNotices add={add} />}
      </View>

      {!add.active && (
        <View
          style={[styles.tools, { right: clearOfPanels.right }]}
          onLayout={({ nativeEvent: { layout } }) => setToolsSize(layout)}>
          <GuideCard />
          <MeasureCard />
          <MapTools
            vertical={stackTools}
            layers={{
              open: imagery && !setAside,
              onPress: () => showImagery(!(imagery && !setAside)),
            }}
          />
          <RoamStartCard wide />
        </View>
      )}

      <View
        style={[styles.zoom, { right: clearOfPanels.right }]}
        onLayout={({ nativeEvent: { layout } }) => setZoomSize(layout)}>
        <ZoomControls />
      </View>

      {picking && (
        <>
          <ShowPin add={add} covered={pickArea.covered} />
          <PickFrame
            side={pickArea.side}
            style={[styles.pick, !pickArea.side && styles.pickCentred]}
            onLayout={pickArea.onCardLayout}>
            <Animated.View
              entering={FadeInDown.duration(220)}
              exiting={FadeOutDown.duration(160)}
              style={styles.shrink}>
              <PickCard
                add={add}
                onConfirm={() => add.confirm(paddingFor({ add: DETAILS_WIDTH }))}
              />
            </Animated.View>
          </PickFrame>
        </>
      )}

      <Dock
        panels={panels}
        controls={controls}
        screen={size}
        onResize={(id, height) =>
          setPanelHeights((known) =>
            known[id] === height ? known : { ...known, [id]: height },
          )
        }
      />

      {!picking && imagery && !setAside && (
        <Movable
          area={size}
          obstacles={obstacles}
          // Along the bottom, in the middle of the free map.
          fallback={(box) => ({
            x: (clearOfPanels.left + size.width - clearOfPanels.right - box.width) / 2,
            y: size.height - box.height - GAP,
          })}>
          {(handle) => (
            <ImageryBar
              handle={handle}
              maxHeight={size.height - PANEL_HEADER - GAP * 3}
              onCollapse={() => showImagery(false)}
              onExpand={showList}
            />
          )}
        </Movable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: 'hidden' },
  header: { padding: space.m, gap: space.m },
  notices: {
    position: 'absolute',
    top: GAP,
    maxWidth: 560,
    gap: space.s,
    pointerEvents: 'box-none',
  },
  tools: {
    position: 'absolute',
    top: GAP,
    gap: space.s,
    alignItems: 'flex-end',
    pointerEvents: 'box-none',
  },
  zoom: { position: 'absolute', bottom: GAP },
  pick: { paddingHorizontal: GAP, paddingBottom: GAP },
  pickCentred: { width: PICK_WIDTH + GAP * 2, maxWidth: '100%', alignSelf: 'center' },
  shrink: { flexShrink: 1 },
  fit: { flexGrow: 0 },
  form: { padding: space.l },
});
