import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Network from 'expo-network';
import type { ReactNode } from 'react';
import { Dimensions } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ExploreScreen } from '@/features/explore/explore-screen';
import type { LocationMapProps } from '@/features/map/map-contract';
import type { Coordinates } from '@/domain/location';
import type { PositionResult } from '@/services/position';
import { ExploreProvider } from '@/state/explore';
import { SessionProvider, useSession } from '@/state/session';
import { UserDataProvider } from '@/state/user-data';

jest.mock('@react-native-async-storage/async-storage', () => ({}));
// The gesture handler's native worklet bindings do not exist in Jest.
jest.mock('react-native-worklets', () => {
  const actual = jest.requireActual('react-native-worklets');
  return new Proxy(actual, {
    get: (target, key) => (key === 'getUIRuntimeHolder' ? undefined : target[key]),
  });
});
// Native map modules are verified on devices and in the browser.
let mockMap: LocationMapProps;
jest.mock('@/features/map/location-map', () => ({
  LocationMap: (props: LocationMapProps) => {
    mockMap = props;
    return null;
  },
}));
// The animated shell is verified in the browser and on a device.
jest.mock('@/features/explore/bottom-sheet', () => {
  const { createElement, Fragment } = jest.requireActual('react');
  const { FlatList, ScrollView } = jest.requireActual('react-native');
  return {
    PEEK_HEIGHT: 96,
    SheetFlatList: FlatList,
    SheetScrollView: ScrollView,
    BottomSheet: ({ header, children }: { header: unknown; children: unknown }) =>
      createElement(Fragment, null, header, children),
  };
});
jest.mock('@/features/explore/use-back-handler', () => ({ useBackHandler: () => {} }));
// There is no navigator here; the map is the screen in front.
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useIsFocused: () => true,
}));
jest.mock('@/services/tile-auth', () => ({ tileAuth: { set: jest.fn(), clear: jest.fn() } }));
jest.mock('@/storage/token-store', () => ({
  tokenStore: { get: async () => 'a.b.c', set: jest.fn(), clear: jest.fn(async () => {}) },
}));
jest.mock('expo-network', () => ({ useNetworkState: jest.fn(() => ({ isConnected: true })) }));

const store = { getItem: async () => null, setItem: async () => {} };
const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

// Synthetic replies in the server's shape; not real records.
const HIT = { id: 7, updatenaam: 'Test Bunker', coordinates: '52.5, 4.25', cityname: 'Testdorp' };
const RECORD = {
  location: { id: 7, updatenaam: 'Test Bunker', coordinates: '52.5, 4.25', war: 'WWII' },
};
// The server does not promise an order.
const AROUND = [
  { id: 8, updatenaam: 'Far Bunker', coordinates: '52.51, 4.25' },
  { id: 9, updatenaam: 'Close Bunker', coordinates: '52.501, 4.25' },
];

function setWidth(width: number) {
  const size = { width, height: 844, scale: 1, fontScale: 1 };
  Dimensions.set({ window: size, screen: size });
}

/** The app only renders the map once signed in. */
function SignedIn({ children }: { children: ReactNode }) {
  return useSession().api ? children : null;
}

function renderScreen(position?: PositionResult) {
  return render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={metrics}>
        <SessionProvider>
          <UserDataProvider store={store}>
            <ExploreProvider getPosition={position ? async () => position : undefined}>
              <SignedIn>
                <ExploreScreen />
              </SignedIn>
            </ExploreProvider>
          </UserDataProvider>
        </SessionProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
}

const search = () => screen.getByLabelText(/^Search by name/);

beforeEach(() => {
  setWidth(390);
  jest.mocked(Network.useNetworkState).mockReturnValue({ isConnected: true });
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    const body = url.includes('/location/search')
      ? [HIT]
      : url.includes('/location/nearby/search')
        ? AROUND
        : url.includes('/location/7/main')
          ? RECORD
          : null;
    return { ok: body !== null, status: body ? 200 : 500, json: async () => body } as Response;
  });
});

afterEach(() => jest.restoreAllMocks());

test('phone layout keeps the list away until asked, and opens it for a search', async () => {
  await renderScreen();

  const openList = await screen.findByRole('button', { name: 'Nearby places' });
  expect(screen.queryByRole('button', { name: 'Show map' })).toBeNull();
  await fireEvent.press(openList);
  await fireEvent.press(screen.getByRole('button', { name: 'Show map' }));
  expect(screen.queryByRole('button', { name: 'Show map' })).toBeNull();
  await fireEvent.changeText(search(), 'test');
  expect(await screen.findByText('1 result')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: /^Test Bunker/ })).toBeOnTheScreen();
});

test('lists the places near you, closest first, with their distance', async () => {
  await renderScreen({
    status: 'ok',
    coordinates: { latitude: 52.5, longitude: 4.25 },
    accuracyMetres: 5,
  });

  await fireEvent.press(await screen.findByRole('button', { name: 'Nearby places' }));

  await screen.findByText('Close Bunker');
  const rows = screen.getAllByRole('button', { name: /Bunker/ });
  expect(rows.map((row) => row.props.accessibilityLabel)).toEqual([
    expect.stringMatching(/^Close Bunker.*110 m away/),
    expect.stringMatching(/^Far Bunker.*1\.1 km away/),
  ]);
});

test('lists what is around typed coordinates when no name matches', async () => {
  jest.mocked(globalThis.fetch).mockImplementation(async (input) => {
    const url = String(input);
    const body = url.includes('/location/nearby/search') ? AROUND : [];
    return { ok: true, status: 200, json: async () => body } as Response;
  });
  await renderScreen();

  await fireEvent.changeText(search(), '52.5, 4.25');

  expect(await screen.findByText('Near 52.50000, 4.25000')).toBeOnTheScreen();
  expect(await screen.findByRole('button', { name: /^Close Bunker/ })).toBeOnTheScreen();
});

test('desktop layout shows the details panel beside the results', async () => {
  setWidth(1280);
  await renderScreen();

  await screen.findByText('Nearby places');
  await fireEvent.changeText(search(), 'test');
  await fireEvent.press(await screen.findByRole('button', { name: /^Test Bunker/ }));

  expect(await screen.findByText('Visiting today')).toBeOnTheScreen();
  expect(screen.getByText('1 result')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Show map' })).toBeNull();
});

test('stays usable when location permission is denied', async () => {
  await renderScreen({ status: 'denied', canAskAgain: false });

  await fireEvent.press(await screen.findByRole('button', { name: 'My location' }));

  expect(await screen.findByText(/Location permission is off/)).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Nearby places' })).toBeOnTheScreen();
});

/** Opens the flow of adding a place; `rest` reports what the map sees once it stops. */
async function startPlacing() {
  await renderScreen();
  await fireEvent.press(await screen.findByRole('button', { name: 'Add new location' }));
  await waitFor(() => expect(mockMap.pick).toBeDefined());
  const rest = (zoom: number, under: Coordinates, { pinAt = [195, 250], card = 400 } = {}) =>
    act(() =>
      mockMap.pick!.onView({
        size: { width: 390, height: 844 },
        covered: { top: 40, left: 0, right: 0, bottom: card },
        zoom,
        under,
        pin: mockMap.pick!.pin,
        pinAt: mockMap.pick!.pin && pinAt,
      }),
    );
  const confirm = () => screen.getByRole('button', { name: 'Use this position' });
  return { rest, confirm };
}

const SPOT = { latitude: 52.5, longitude: 4.25 };
const ELSEWHERE = { latitude: 52.6, longitude: 4.3 };

test('puts the pin of a new place down by itself once the map is close enough', async () => {
  const { rest, confirm } = await startPlacing();

  // Zoomed out it stays in view, wherever the map goes.
  await rest(12, ELSEWHERE);
  expect(mockMap.pick!.floating).toBe(true);
  expect(mockMap.handles).toEqual([]);
  expect(confirm()).toBeDisabled();
  await act(() => mockMap.onMeasurePoint!(SPOT));
  expect(mockMap.camera).toMatchObject({ coordinates: SPOT, zoom: 16 });

  await rest(16, SPOT);
  expect(mockMap.pick!.floating).toBe(false);
  await rest(17, ELSEWHERE);
  expect(screen.getByText('52.50000, 4.25000')).toBeOnTheScreen();
  expect(confirm()).toBeEnabled();

  // It is then the user's to move.
  const pressed = { latitude: 52.5002, longitude: 4.2502 };
  await act(() => mockMap.onMeasurePoint!(pressed));
  expect(screen.getByText('52.50020, 4.25020')).toBeOnTheScreen();
  const dragged = { latitude: 52.5001, longitude: 4.2501 };
  await act(() => mockMap.onHandle('start', mockMap.handles[0], pressed));
  await act(() => mockMap.onHandle('end', mockMap.handles[0], dragged));
  expect(mockMap.handles).toMatchObject([{ kind: 'pin', coordinates: dragged }]);

  await rest(12, ELSEWHERE);
  expect(mockMap.handles).toMatchObject([{ coordinates: dragged, fixed: true }]);
  expect(confirm()).toBeDisabled();
});

test('brings a pin that is out of sight back into view', async () => {
  const { rest } = await startPlacing();
  await rest(17, SPOT);
  await rest(17, SPOT);
  expect(screen.queryByRole('button', { name: 'Show pin' })).toBeNull();

  // A card that grows over the pin moves the map by itself.
  const before = mockMap.camera?.key;
  await rest(17, SPOT, { card: 700 });
  expect(mockMap.camera?.key).not.toBe(before);
  expect(mockMap.camera).toMatchObject({ coordinates: SPOT, padding: { bottom: expect.any(Number) } });

  // Panning it away only offers to go back.
  await rest(17, SPOT, { card: 700, pinAt: [195, 100] });
  const panned = mockMap.camera!.key;
  await rest(17, ELSEWHERE, { card: 700, pinAt: [-80, 100] });
  expect(mockMap.camera!.key).toBe(panned);
  await fireEvent(screen.getByTestId('pick-card'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 444, width: 390, height: 400 } },
  });
  await fireEvent.press(screen.getByRole('button', { name: 'Show pin' }));
  expect(mockMap.camera!.key).not.toBe(panned);
  expect(mockMap.camera).toMatchObject({ coordinates: SPOT });
});

test('explains that the device is offline', async () => {
  jest.mocked(Network.useNetworkState).mockReturnValue({ isConnected: false });

  await renderScreen();

  expect(await screen.findByText(/You are offline/)).toBeOnTheScreen();
});
