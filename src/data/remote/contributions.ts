/**
 * Reads and writes for user contributions. Methods, paths and field names follow the
 * existing bunkerapp.nl web client. Every write here changes production data.
 */
import { z } from 'zod';

import { i18n } from '@/i18n/instance';

import { ApiError, createRemoteApi, type RemoteApi } from './api';
import { htmlToText } from './mappers';

const text = z
  .union([z.string(), z.number()])
  .nullish()
  .catch('')
  .transform((v) => htmlToText(String(v ?? '')));
/** File names and paths are used as they are, not treated as HTML. */
const path = z
  .string()
  .nullish()
  .catch('')
  .transform((v) => v ?? '');
const id = z.coerce.number().int().positive();

/** Keeps the readable rows, so one odd record does not hide the whole list. */
const rows = <T extends z.ZodType>(row: T) =>
  z
    .array(z.unknown())
    .nullable()
    .transform((list) =>
      (list ?? []).flatMap((item): z.output<T>[] => {
        const result = row.safeParse(item);
        return result.success ? [result.data] : [];
      }),
    );

const encodePath = (value: string) =>
  value.split('/').filter(Boolean).map(encodeURIComponent).join('/');

const placeOf = (...parts: string[]) => parts.filter(Boolean).join(', ');

// --- Photos -----------------------------------------------------------------

/**
 * The upload and rotate endpoints answer with a string that may not be JSON, which
 * `api.send` cannot read. This client reuses it with a tolerant body reader.
 */
function textReply(api: RemoteApi, fetchImpl: typeof fetch) {
  return createRemoteApi({
    baseUrl: api.baseUrl,
    token: api.tileHeaders.Authorization,
    fetchImpl: async (url, init) => {
      const response = await fetchImpl(url, init);
      const body = await response.text();
      return {
        ok: response.ok,
        status: response.status,
        json: async () => {
          try {
            return JSON.parse(body) as unknown;
          } catch {
            return body.trim();
          }
        },
      } as Response;
    },
  });
}

async function sendForText(
  api: RemoteApi,
  endpoint: string,
  body: object | FormData,
  fetchImpl: typeof fetch,
): Promise<string> {
  try {
    return await textReply(api, fetchImpl).send('POST', endpoint, body, z.string().min(1));
  } catch (error) {
    // A request through the session's own client signs out if the token has expired.
    if (error instanceof ApiError && error.status === 401) {
      await api.get('user/get_visited', z.unknown()).catch(() => undefined);
    }
    throw error;
  }
}

const temporaryUrl = (api: RemoteApi, file: string) =>
  `${api.service}/temp_pictures/${file.replace(/^\/+/, '')}`;

/** Stores one photo temporarily; it is only submitted by `savePhotos`. Returns its URL. */
export async function uploadPhoto(
  api: RemoteApi,
  photo: { image: Blob; filename: string; locationId: number; uploadId: number },
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const form = new FormData();
  form.append('upload_type', 'pictures');
  form.append('image', photo.image, photo.filename);
  form.append('matchingid', String(photo.locationId));
  form.append('unique_upload_id', String(photo.uploadId));
  return temporaryUrl(api, await sendForText(api, 'location/upload', form, fetchImpl));
}

export async function rotatePhoto(
  api: RemoteApi,
  url: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const reply = await sendForText(
    api,
    'location/rotate_image',
    { upload_type: 'pictures', fileLocation: url },
    fetchImpl,
  );
  const next = /^https?:\/\//.test(reply) ? reply : temporaryUrl(api, reply);
  return `${next.split('?')[0]}?timestamp=${Date.now()}`;
}

export function deletePhoto(api: RemoteApi, url: string): Promise<unknown> {
  return api.send('POST', 'location/delete_image', { upload_type: 'pictures', fileLocation: url });
}

export async function savePhotos(api: RemoteApi, locationId: number, urls: string[]) {
  const saved = await api.send(
    'POST',
    'location/save_images',
    { upload_type: 'pictures', files: urls, matchingid: String(locationId) },
    z.array(z.unknown()),
  );
  if (saved.length !== urls.length) throw new ApiError(i18n.t('app.errors.notAllSaved'));
}

// --- Chat pictures ------------------------------------------------------------

const chatPictureUrl = (api: RemoteApi, file: string) =>
  `${api.service}/chat_pictures/${file.replace(/^\/+/, '')}`;

/** Stores one picture for a message being written. Returns its URL. */
export async function uploadChatPicture(
  api: RemoteApi,
  photo: { image: Blob; filename: string; groupId: number; uploadId: number },
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const form = new FormData();
  form.append('upload_type', 'chat');
  form.append('image', photo.image, photo.filename);
  form.append('matchingid', String(photo.groupId));
  form.append('unique_upload_id', String(photo.uploadId));
  return chatPictureUrl(api, await sendForText(api, 'location/upload', form, fetchImpl));
}

/** Keeps uploaded pictures; the returned ids are sent along with the message. */
export async function saveChatPictures(
  api: RemoteApi,
  groupId: number,
  urls: string[],
): Promise<number[]> {
  const saved = await api.send(
    'POST',
    'location/save_images',
    { upload_type: 'chat', files: urls, matchingid: String(groupId) },
    z.array(z.object({ id })),
  );
  if (saved.length !== urls.length) throw new ApiError(i18n.t('app.errors.notAllSaved'));
  return saved.map((s) => s.id);
}

export function deleteChatPicture(api: RemoteApi, url: string): Promise<unknown> {
  return api.send('POST', 'location/delete_image', { upload_type: 'chat', fileLocation: url });
}

// --- Reports and new places -------------------------------------------------

export const REPORT_MIN = 10;
export const REPORT_MAX = 2500;

export function sendReport(api: RemoteApi, locationId: number, message: string): Promise<unknown> {
  return api.send('POST', 'location/new_report', { message, updateid: locationId });
}

export type NewLocation = {
  name: string;
  description: string;
  latitude: number;
  longitude: number;
  war: string;
  builder: string;
  /** '', 'broken', 'museum' or 'monument'. */
  type: string;
  /** A drawn line, or an area when 0 wide; `latitude` and `longitude` are its middle. */
  drawing?: {
    points: readonly { latitude: number; longitude: number }[];
    widthMetres: number;
    color: string;
  };
};

/** Submits a place for moderation and returns its server id. */
export function createLocation(api: RemoteApi, place: NewLocation): Promise<number> {
  return api.send(
    'POST',
    'location/new_location',
    {
      name: place.name,
      description: place.description,
      // The server expects longitude first.
      coordinates: [place.longitude, place.latitude],
      war: place.war,
      builder: place.builder,
      soorticon: place.type,
      // The same fields, in the same format, as drawings made in the admin tool.
      ...(place.drawing && {
        coordinatesPoly: JSON.stringify(
          place.drawing.points.map((p) => [p.longitude, p.latitude]),
        ),
        polylinewidth: place.drawing.widthMetres,
        polylinestyle: place.drawing.color,
      }),
    },
    id,
  );
}

// --- Contributions ------------------------------------------------------------

const reportSchema = z
  .object({
    id,
    updateid: id,
    message: text,
    admin_reply: text,
    status: z.coerce.number().catch(0),
    timestamp_created: text,
    updatenaam: text,
    cityname: text,
    menunaam: text,
    country: text,
    value: z.coerce.number().catch(0),
  })
  .transform((r) => ({
    id: r.id,
    locationId: r.updateid,
    name: r.updatenaam || i18n.t('app.common.unnamedPlace'),
    place: placeOf(r.menunaam.replace(/_/g, ' '), r.cityname, r.country),
    message: r.message,
    reply: r.admin_reply,
    /** 0 open, 1 in progress, 2 closed. */
    status: r.status,
    date: r.timestamp_created.slice(0, 10),
    unapproved: r.value === 10,
  }));
export type Report = z.output<typeof reportSchema>;

export function listReports(api: RemoteApi): Promise<Report[]> {
  return api.get('reports/list', rows(reportSchema));
}

export type PlacePhoto = { key: string; locationId: number; name: string; detail: string; url: string };

export async function listSubmittedPhotos(api: RemoteApi): Promise<PlacePhoto[]> {
  const schema = z.object({
    updateid: id,
    updatenaam: text,
    dir: path.pipe(z.string().min(1)),
    changeid: text,
    value: z.coerce.number().catch(0),
  });
  const photos = await api.get('reports/list_pictures', rows(schema));
  // Value 0 means the photo still awaits approval.
  return photos
    .filter((p) => p.value === 0)
    .map((p) => ({
      key: p.dir,
      locationId: p.updateid,
      name: p.updatenaam || i18n.t('app.common.unnamedPlace'),
      detail: p.changeid.slice(0, 10),
      url: api.imageUrl(`temp_pictures/${encodePath(p.dir)}`),
    }));
}

export type ListedPlace = {
  id: number;
  name: string;
  place: string;
  reporter: string;
  demolished: boolean;
  imageUrl?: string;
};

const placeRowSchema = z.object({
  id,
  updatenaam: text,
  updatedir: path,
  firstImage: path,
  menunaam: text,
  soorticon: text,
  cityname: text,
  countryname: text,
  reportedby: text,
});

async function listPlaces(api: RemoteApi, endpoint: string): Promise<ListedPlace[]> {
  const places = await api.get(endpoint, rows(placeRowSchema));
  return places.map((p) => ({
    id: p.id,
    name: p.updatenaam || i18n.t('app.common.unnamedPlace'),
    place: placeOf(p.menunaam.replace(/_/g, ' '), p.cityname, p.countryname),
    reporter: p.reportedby,
    demolished: p.soorticon === 'broken',
    imageUrl: p.firstImage
      ? api.imageUrl(`images/${encodePath(`${p.updatedir}/${p.firstImage}`)}`)
      : undefined,
  }));
}

export const listSubmittedLocations = (api: RemoteApi) => listPlaces(api, 'reports/list_locations');

// --- New uploads ----------------------------------------------------------------

export const listNewLocations = (api: RemoteApi) => listPlaces(api, 'new_uploaded_locations');

export async function listNewPhotos(api: RemoteApi): Promise<PlacePhoto[]> {
  const schema = z.object({
    updateid: id,
    dir: path.pipe(z.string().min(1)),
    updatenaam: text,
    username: text,
  });
  const photos = await api.get('new_uploaded_pictures', rows(schema));
  return photos.map((p, index) => ({
    key: `${index}:${p.dir}`,
    locationId: p.updateid,
    name: p.updatenaam || i18n.t('app.common.unnamedPlace'),
    detail: p.username,
    url: api.imageUrl(`images/${encodePath(p.dir)}`),
  }));
}

// --- Visited ------------------------------------------------------------------

const visitedCache = new WeakMap<RemoteApi, Promise<Set<number>>>();
const visitsInFlight = new WeakMap<RemoteApi, Map<number, Promise<void>>>();

/** Ids of the places visited according to the account; read once per session. */
export function visitedIds(api: RemoteApi): Promise<Set<number>> {
  let pending = visitedCache.get(api);
  if (!pending) {
    pending = api
      .get('user/get_visited', rows(z.object({ updateid: id })))
      .then((list) => new Set(list.map((v) => v.updateid)));
    visitedCache.set(api, pending);
    pending.catch(() => visitedCache.delete(api));
  }
  return pending;
}

/** Adds a visit to the account. The server has no endpoint to remove one. */
export function setVisited(
  api: RemoteApi,
  locationId: number,
  date = new Date(),
  /** `gps` for visits noticed from the position, as the old app calls them. */
  mode: 'manual' | 'gps' = 'manual',
): Promise<void> {
  const running = visitsInFlight.get(api) ?? new Map<number, Promise<void>>();
  visitsInFlight.set(api, running);
  let pending = running.get(locationId);
  if (!pending) {
    pending = (async () => {
      // Avoids a duplicate visit; if the list cannot be read, the write still goes ahead.
      const known = await visitedIds(api).catch(() => undefined);
      if (known?.has(locationId)) return;
      await api.send('POST', 'user/set_visited', [
        { id: locationId, date: date.toISOString(), type: 'location', mode },
      ]);
      known?.add(locationId);
    })().finally(() => running.delete(locationId));
    running.set(locationId, pending);
  }
  return pending;
}
