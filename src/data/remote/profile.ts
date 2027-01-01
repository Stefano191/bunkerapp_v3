/** Profile and account-settings calls, with lenient validation of what the server returns. */
import { z } from 'zod';

import { i18n } from '@/i18n/instance';
import type { Settings } from '@/state/settings';

import { ApiError, type RemoteApi } from './api';
import { htmlToText } from './mappers';

const raw = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((v) => (v === null || v === undefined ? '' : String(v)));
const text = raw.transform(htmlToText);
const id = z.coerce.number().int().positive();

/** Each entry is checked on its own, so one odd record does not hide the rest. */
function listOf<T extends z.ZodType>(item: T) {
  return z
    .array(z.unknown())
    .catch([])
    .transform((rows) =>
      rows.flatMap((row): z.output<T>[] => {
        const result = item.safeParse(row);
        return result.success ? [result.data] : [];
      }),
    );
}

const placeShape = {
  updatenaam: text,
  updatedir: raw,
  firstImage: raw,
  soorticon: raw,
  menunaam: text,
  cityname: text,
  countryname: text,
  timestamp: raw,
};

export type PlaceEntry = {
  locationId: number;
  name: string;
  place: string;
  demolished: boolean;
  date?: string;
  /** Path below the server's image root. */
  image?: string;
};

export type PhotoEntry = {
  locationId: number;
  name: string;
  place: string;
  uploader: string;
  image: string;
};

type PlaceRow = {
  updatenaam: string;
  updatedir: string;
  firstImage: string;
  soorticon: string;
  menunaam: string;
  cityname: string;
  countryname: string;
  timestamp: string;
};

const joinPlace = (...parts: string[]) => parts.filter(Boolean).join(', ');

function toPlace(row: PlaceRow, locationId: number): PlaceEntry {
  return {
    locationId,
    name: row.updatenaam || i18n.t('app.common.unnamedPlace'),
    place: joinPlace(row.menunaam.replace(/_/g, ' '), row.cityname, row.countryname),
    demolished: row.soorticon === 'broken',
    date: /^\d{4}-\d{2}-\d{2}/.exec(row.timestamp)?.[0],
    image: row.firstImage
      ? `${row.updatedir.replace(/\/?$/, '/')}${row.firstImage}`
      : undefined,
  };
}

const statsSchema = z.object({
  uploaded_pictures: listOf(
    z.object({
      updateid: id,
      dir: raw.pipe(z.string().min(1)),
      username: text,
      updatenaam: text,
      menunaam: text,
      cityname: text,
      countryname: text,
    }),
  ),
  uploaded_locations: listOf(z.object({ ...placeShape, id })),
  // In the view log `id` is the log entry; `matchingid` is the location.
  locations_viewed: listOf(z.object({ ...placeShape, matchingid: id })),
  locations_visited: listOf(z.object({ ...placeShape, updateid: id })),
});

export type UserStats = {
  photos: PhotoEntry[];
  uploaded: PlaceEntry[];
  viewed: PlaceEntry[];
  visited: PlaceEntry[];
};

export async function fetchUserStats(api: RemoteApi, userId?: number): Promise<UserStats> {
  const stats = await api.get(userId ? `user/stats/${userId}` : 'user/stats', statsSchema);
  return {
    photos: stats.uploaded_pictures.map((row) => ({
      locationId: row.updateid,
      name: row.updatenaam || i18n.t('app.common.unnamedPlace'),
      place: joinPlace(row.cityname, row.countryname),
      uploader: row.username,
      image: row.dir,
    })),
    uploaded: stats.uploaded_locations.map((row) => toPlace(row, row.id)),
    viewed: stats.locations_viewed.map((row) => toPlace(row, row.matchingid)),
    visited: stats.locations_visited.map((row) => toPlace(row, row.updateid)),
  };
}

const userSchema = z
  .object({
    id: z.coerce.number().catch(0),
    username: z.string().min(1),
    email: text,
    userrank: z.coerce.number().catch(0),
    profilepicture: raw,
    firstname: text,
    lastname: text,
    phone: text,
    address: text,
    housenumber: text,
    housenumber_ext: text,
    postalcode: text,
    city: text,
    country: text,
    profile_visible: z.coerce.number().catch(0),
  })
  .transform(({ userrank, profilepicture, profile_visible, ...user }) => ({
    ...user,
    rank: userrank,
    picture: profilepicture,
    isPublic: profile_visible === 1,
  }));

export type UserData = z.output<typeof userSchema>;

/** Without an id the server returns the signed-in user. */
export const fetchUserData = (api: RemoteApi, userId?: number) =>
  api.get(
    userId ? `user/get_other_user_data/${userId}` : 'user/get_other_user_data',
    userSchema,
  );

export type FoundUser = { id: number; username: string; rank: number; picture: string };

export async function searchUsers(api: RemoteApi, search: string): Promise<FoundUser[]> {
  const rows = await api.send(
    'POST',
    'user/search',
    { search: search.trim() },
    z.array(z.unknown()),
  );
  const found = listOf(
    z.object({
      id,
      username: z.string().min(1),
      userrank: z.coerce.number().catch(0),
      profilepicture: raw,
    }),
  ).parse(rows);
  return found.map(({ userrank, profilepicture, ...user }) => ({
    ...user,
    rank: userrank,
    picture: profilepicture,
  }));
}

/** Translation key of a user rank that is shown as a badge, if any. */
export function rankKey(rank: number): string | undefined {
  const name = rank === 10 ? 'admin' : rank === 5 ? 'mod' : rank === 1 ? 'bot' : undefined;
  return name && `chat.app_ranks.${name}`;
}

export const PERSONAL_FIELDS = [
  'firstname',
  'lastname',
  'phone',
  'address',
  'housenumber',
  'housenumber_ext',
  'postalcode',
  'city',
  'country',
] as const;
export type PersonalData = Record<(typeof PERSONAL_FIELDS)[number], string>;

export function updatePersonalData(api: RemoteApi, data: PersonalData) {
  const body = Object.fromEntries(PERSONAL_FIELDS.map((field) => [field, data[field].trim()]));
  return api.send('POST', 'user/update_personal_data', {
    ...body,
    housenumber_ext: data.housenumber_ext.trim() || null,
  });
}

const encodePath = (path: string) =>
  path
    .split('/')
    .filter((part) => part !== '' && part !== '.' && part !== '..')
    .map(encodeURIComponent)
    .join('/');

export const recordImageUrl = (api: RemoteApi, path: string) =>
  api.imageUrl(`images/${encodePath(path)}`);

export const profilePictureUrl = (api: RemoteApi, name: string) =>
  `${api.service}/profile_pictures/${encodePath(name)}`;

/** The upload reply is the new file's path, sent either as plain text or as a JSON string. */
async function uploadFile(api: RemoteApi, form: FormData, fetchImpl: typeof fetch) {
  let response: Response;
  try {
    response = await fetchImpl(`${api.service}/location/upload`, {
      method: 'POST',
      headers: api.tileHeaders,
      body: form,
    });
  } catch {
    throw new ApiError(i18n.t('app.errors.unreachable'));
  }
  if (!response.ok) {
    throw new ApiError(i18n.t('app.errors.status', { status: response.status }), response.status);
  }
  let reply = (await response.text()).trim();
  if (reply.startsWith('"')) reply = String(JSON.parse(reply));
  if (!reply || /[\s<>{}]/.test(reply)) {
    throw new ApiError(i18n.t('app.errors.format'));
  }
  return reply.replace(/^\/+/, '');
}

/** Uploads to the temporary folder and then saves it as the profile picture. */
export async function uploadProfilePicture(
  api: RemoteApi,
  image: Blob,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const form = new FormData();
  form.append('upload_type', 'profile');
  form.append('image', image, 'image.jpg');
  form.append('matchingid', '1');
  form.append('unique_upload_id', String(Date.now()));
  const path = await uploadFile(api, form, fetchImpl);
  await api.send(
    'POST',
    'location/save_images',
    { upload_type: 'profile', files: [`${api.service}/profile_pictures/${path}`], matchingid: '1' },
    z.array(z.unknown()).min(1),
  );
}

export function removeProfilePicture(api: RemoteApi, name: string) {
  return api.send('POST', 'location/delete_image', {
    upload_type: 'profile',
    fileLocation: `${api.service}/profile_pictures/${name}`,
  });
}

export const SERVER_TOGGLES = [
  'app_speech',
  'map_show_flags',
  'map_show_rounded_images',
  'map_show_menus',
  'auto_theme',
  'dark_mode',
  'profile_visible',
  'show_full_name',
  'profilepicture_visible',
  'profile_uploaded_pictures_visible',
  'profile_uploaded_locations_visible',
  'profile_viewed_locations_visible',
  'profile_visited_locations_visible',
  'receive_contribution_emails',
  'receive_uploaded_location_emails',
  'receive_uploaded_pictures_emails',
  'receive_news_emails',
  'receive_news_notifications',
] as const;
export type ServerToggle = (typeof SERVER_TOGGLES)[number];

export type ServerSettings = Record<ServerToggle, number | null> & { language: string | null };

const flag = z.coerce.number().nullish().catch(null);
const serverSettingsSchema = z
  .object({
    language: z.string().nullish().catch(null),
    ...(Object.fromEntries(SERVER_TOGGLES.map((name) => [name, flag])) as Record<
      ServerToggle,
      typeof flag
    >),
  })
  .transform(
    (values) =>
      Object.fromEntries(
        Object.entries(values).map(([name, value]) => [name, value ?? null]),
      ) as ServerSettings,
  );

export const fetchServerSettings = (api: RemoteApi) =>
  api.get('user/get_settings', serverSettingsSchema);

/**
 * Keeps the account settings in step. The server *flips* a switch when it receives only its
 * name, so one is sent only when the server differs, and requests run one at a time.
 */
export function createSettingsSync(api: RemoteApi, initial: ServerSettings) {
  let current = initial;
  let queue: Promise<unknown> = Promise.resolve();

  function enqueue(change: () => { type: string; value?: string } | null) {
    const run = queue.then(async () => {
      const body = change();
      if (body) current = await api.send('POST', 'user/set_settings', body, serverSettingsSchema);
      return current;
    });
    queue = run.catch(() => undefined);
    return run;
  }

  const set = (name: ServerToggle, on: boolean) =>
    enqueue(() => ((current[name] === 1) === on ? null : { type: name }));

  return {
    set,
    setLanguage: (code: string) => enqueue(() => ({ type: 'language', value: code })),
    async setTheme(theme: Settings['theme']) {
      const result = await set('auto_theme', theme === 'auto');
      return theme === 'auto' ? result : set('dark_mode', theme === 'dark');
    },
  };
}
export type SettingsSync = ReturnType<typeof createSettingsSync>;

/** The local settings that the account has a value for. */
export function toLocalSettings(server: ServerSettings): Partial<Settings> {
  const local: Partial<Settings> = {};
  if (server.auto_theme === 1) local.theme = 'auto';
  else if (server.dark_mode !== null) local.theme = server.dark_mode === 1 ? 'dark' : 'light';
  const toggles = [
    ['map_show_flags', 'showFlags'],
    ['map_show_rounded_images', 'showPhotos'],
    ['map_show_menus', 'showAreaLabels'],
    ['app_speech', 'speakNames'],
  ] as const;
  for (const [remote, name] of toggles) {
    if (server[remote] !== null) local[name] = server[remote] === 1;
  }
  return local;
}
