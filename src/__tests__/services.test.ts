import { directionsUrl } from '@/services/external-navigation';
import { locateOnce } from '@/services/position';

function api(overrides: Record<string, unknown> = {}) {
  return {
    hasServicesEnabledAsync: jest.fn(async () => true),
    requestForegroundPermissionsAsync: jest.fn(async () => ({
      status: 'granted',
      canAskAgain: true,
    })),
    getCurrentPositionAsync: jest.fn(async () => ({
      coords: { latitude: 52, longitude: 4, accuracy: 8 },
    })),
    ...overrides,
  } as unknown as Parameters<typeof locateOnce>[0] & { getCurrentPositionAsync: jest.Mock };
}

test('returns a single foreground fix', async () => {
  await expect(locateOnce(api())).resolves.toEqual({
    status: 'ok',
    coordinates: { latitude: 52, longitude: 4 },
    accuracyMetres: 8,
  });
});

test('does not read the position when permission is denied', async () => {
  const denied = api({
    requestForegroundPermissionsAsync: async () => ({ status: 'denied', canAskAgain: false }),
  });

  await expect(locateOnce(denied)).resolves.toEqual({ status: 'denied', canAskAgain: false });
  expect(denied.getCurrentPositionAsync).not.toHaveBeenCalled();
});

test('reports disabled services, errors and timeouts as unavailable', async () => {
  await expect(locateOnce(api({ hasServicesEnabledAsync: async () => false }))).resolves.toEqual({
    status: 'unavailable',
    reason: 'services-off',
  });

  const noFix = { status: 'unavailable', reason: 'no-fix' };
  const failing = api({
    getCurrentPositionAsync: async () => {
      throw new Error('no signal');
    },
  });
  await expect(locateOnce(failing)).resolves.toEqual(noFix);

  const hanging = api({ getCurrentPositionAsync: () => new Promise(() => {}) });
  await expect(locateOnce(hanging, 5)).resolves.toEqual(noFix);
});

test('builds a directions link for each platform', () => {
  const point = { latitude: 52.5, longitude: 4.25 };

  expect(directionsUrl('ios', point, 'Fort')).toBe('https://maps.apple.com/?daddr=52.5,4.25');
  expect(directionsUrl('android', point, 'Fort (north)')).toBe(
    'geo:52.5,4.25?q=52.5,4.25(Fort%20%20north%20)',
  );
  expect(directionsUrl('web', point, 'Fort')).toContain('destination=52.5,4.25');
});
