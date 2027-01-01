import { Text } from 'react-native';
import { Stack } from 'expo-router';
import { renderRouter, screen } from 'expo-router/testing-library';

import RootLayout from '@/app/_layout';
import { tokenStore } from '@/storage/token-store';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async () => null,
  setItem: async () => {},
}));
jest.mock('react-native-worklets', () => {
  const actual = jest.requireActual('react-native-worklets');
  return new Proxy(actual, {
    get: (target, key) => (key === 'getUIRuntimeHolder' ? undefined : target[key]),
  });
});
jest.mock('@/features/navigation/location-feed', () => ({}));
jest.mock('@/services/tile-auth', () => ({ tileAuth: { set: jest.fn(), clear: jest.fn() } }));
jest.mock('@/storage/token-store', () => ({
  tokenStore: { get: jest.fn(), set: jest.fn(), clear: jest.fn(async () => {}) },
}));

const page = (name: string) =>
  function Page() {
    return <Text>{name}</Text>;
  };

const open = (initialUrl: string) =>
  renderRouter(
    {
      _layout: RootLayout,
      '(app)/_layout': () => <Stack />,
      '(app)/index': page('map'),
      '(app)/profile': page('profile'),
      'sign-in': page('sign in'),
      register: page('register'),
      'forgot-password': page('forgot password'),
    },
    { initialUrl },
  );

test.each(['/', '/profile'])('signed out, %s leads to sign-in', async (url) => {
  jest.mocked(tokenStore.get).mockResolvedValue(null);

  await open(url);

  expect(await screen.findByText('sign in')).toBeOnTheScreen();
  expect(screen.queryByText(/^(map|profile)$/)).toBeNull();
});

test('signed out, registering stays reachable', async () => {
  jest.mocked(tokenStore.get).mockResolvedValue(null);

  await open('/register');

  expect(await screen.findByText('register')).toBeOnTheScreen();
});

test.each([
  ['/profile', 'profile'],
  ['/sign-in', 'map'],
])('signed in, %s shows the app', async (url, shown) => {
  jest.mocked(tokenStore.get).mockResolvedValue('a.b.c');

  await open(url);

  expect(await screen.findByText(shown)).toBeOnTheScreen();
  expect(screen.queryByText('sign in')).toBeNull();
});
