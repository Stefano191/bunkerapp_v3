import { createRemoteApi } from '@/data/remote/api';
import { AuthError, register, requestResetCode, validateRegistration } from '@/data/remote/auth';
import {
  createSettingsSync,
  fetchServerSettings,
  fetchUserStats,
  uploadProfilePicture,
} from '@/data/remote/profile';
import { nativeFilePart } from '@/features/profile/pick-picture';

const reply = (body: unknown, status = 200) =>
  ({
    ok: status < 400,
    status,
    json: async () => (typeof body === 'string' ? JSON.parse(body) : body),
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  }) as Response;

const calls = (fetchImpl: jest.Mock) =>
  fetchImpl.mock.calls.map(([url, init]) => ({ url, body: init?.body }));

const apiWith = (fetchImpl: jest.Mock) =>
  createRemoteApi({ baseUrl: 'https://api.test', token: 't', fetchImpl });

const VALID = {
  username: 'explorer1',
  password: 'longenough',
  passwordRepeat: 'longenough',
  email: 'a@example.com',
  emailRepeat: 'a@example.com',
  firstName: 'Ada',
  lastName: 'Byron',
};

test('registration rules match the web app', () => {
  expect(validateRegistration(VALID)).toEqual({});
  expect(
    validateRegistration({
      ...VALID,
      username: 'ab_cdefg',
      password: 'has space in',
      emailRepeat: 'b@example.com',
      firstName: 'A',
    }),
  ).toEqual({
    username: 'register.errors.Username can only contain letters and numbers',
    password: 'register.errors.Password cannot contain spaces',
    passwordRepeat: 'register.errors.Passwords must match',
    emailRepeat: 'register.errors.Emails must match',
    firstName: 'register.errors.First name must be at least 2 characters long',
  });
});

test('a server refusal is turned into its translation key', async () => {
  const refused = jest.fn(async () => reply('"Username already exists"', 400));
  await expect(register(VALID, 'nl-NL', refused)).rejects.toEqual(
    new AuthError('register.errors.Username already exists'),
  );

  const odd = jest.fn(async () => reply('<html>boom</html>', 500));
  await expect(requestResetCode('someone', odd)).rejects.toEqual(
    new AuthError('forgot_password.errors.Something went wrong'),
  );
});

test('a reset request says whether it was given an email address or a username', async () => {
  const fetchImpl = jest.fn(async () => reply('ok'));
  await requestResetCode(' a@example.com ', fetchImpl);
  await requestResetCode('explorer1', fetchImpl);

  expect(calls(fetchImpl).map((call) => JSON.parse(call.body))).toEqual([
    { email: 'a@example.com', username: '' },
    { email: '', username: 'explorer1' },
  ]);
});

test('viewed places use the location id, not the id of the log entry', async () => {
  const fetchImpl = jest.fn(async () =>
    reply({
      locations_viewed: [
        { id: 999, matchingid: '7', updatenaam: 'A &amp; B', updatedir: 'items/1', firstImage: 'x.jpg' },
        { id: 1000, matchingid: null },
      ],
      uploaded_pictures: null,
    }),
  );

  const stats = await fetchUserStats(apiWith(fetchImpl), 3);

  expect(calls(fetchImpl)[0].url).toBe('https://api.test/location_service/api/user/stats/3');
  expect(stats.viewed).toEqual([
    expect.objectContaining({ locationId: 7, name: 'A & B', image: 'items/1/x.jpg' }),
  ]);
  expect(stats.photos).toEqual([]);
});

test('account settings are flipped only when they differ', async () => {
  const server = { auto_theme: 1, dark_mode: 0, map_show_flags: 1 };
  const fetchImpl = jest.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const { type } = JSON.parse(String(init.body)) as { type: keyof typeof server };
      server[type] = server[type] === 1 ? 0 : 1;
    }
    return reply({ ...server });
  });
  const api = apiWith(fetchImpl);
  const sync = createSettingsSync(api, await fetchServerSettings(api));
  fetchImpl.mockClear();

  // The second request for the same value arrives while the first is still running.
  await Promise.all([sync.set('map_show_flags', false), sync.set('map_show_flags', false)]);
  await sync.setTheme('dark');

  expect(calls(fetchImpl).map((call) => JSON.parse(call.body))).toEqual([
    { type: 'map_show_flags' },
    { type: 'auto_theme' },
    { type: 'dark_mode' },
  ]);
  expect(server).toEqual({ auto_theme: 0, dark_mode: 1, map_show_flags: 0 });
});

test('a profile picture is uploaded and then saved', async () => {
  const fetchImpl = jest.fn(async (url: string) =>
    reply(url.endsWith('/upload') ? '/7/new.jpg' : [{}]),
  );
  await uploadProfilePicture(apiWith(fetchImpl), new Blob(['jpg']), fetchImpl as typeof fetch);

  const [upload, save] = calls(fetchImpl);
  expect(upload.url).toBe('https://api.test/location_service/api/location/upload');
  expect(save.url).toBe('https://api.test/location_service/api/location/save_images');
  expect(JSON.parse(save.body)).toEqual({
    upload_type: 'profile',
    files: ['https://api.test/location_service/api/profile_pictures/7/new.jpg'],
    matchingid: '1',
  });
});

test('the native photo part ends up in the multipart body of the Expo fetch', async () => {
  // The device's FormData and body encoder; Jest's own FormData only takes real Blobs.
  const NativeFormData = jest.requireActual('react-native/Libraries/Network/FormData').default;
  jest.requireActual('expo/src/winter/FormData').installFormDataPatch(NativeFormData);
  const { convertFormDataAsync } = jest.requireActual('expo/src/winter/fetch/convertFormData');
  const form = new NativeFormData();
  form.append('image', nativeFilePart('file:///photo.jpg', btoa('jpg')), 'image.jpg');

  const { body } = await convertFormDataAsync(form, 'b');

  expect(new TextDecoder().decode(body)).toBe(
    '--b\r\ncontent-disposition: form-data; name="image"; filename="image.jpg"\r\n' +
      'content-type: image/jpeg\r\n\r\njpg\r\n--b--\r\n',
  );
});
