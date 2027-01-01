import { createRemoteApi } from '@/data/remote/api';
import {
  createLocation,
  deletePhoto,
  listNewLocations,
  listNewPhotos,
  listReports,
  listSubmittedLocations,
  listSubmittedPhotos,
  rotatePhoto,
  savePhotos,
  sendReport,
  setVisited,
  uploadPhoto,
} from '@/data/remote/contributions';
import { checkDraft } from '@/features/contributions/new-location-form';

const SERVICE = 'https://api.test/location_service/api';

const reply = (body: unknown, status = 200) => {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status < 400,
    status,
    text: async () => text,
    json: async () => JSON.parse(text) as unknown,
  } as Response;
};

/** Never reaches a network: every request goes to this mock. */
function setup(respond: (url: string) => Response) {
  const fetchImpl = jest.fn(async (url: RequestInfo | URL, _init?: RequestInit) =>
    respond(String(url)),
  );
  const api = createRemoteApi({ baseUrl: 'https://api.test', token: 'token', fetchImpl });
  const sent = (index = 0) => {
    const [url, init] = fetchImpl.mock.calls[index];
    return {
      url: String(url).replace(`${SERVICE}/`, ''),
      method: init?.method ?? 'GET',
      body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : init?.body,
    };
  };
  return { api, fetchImpl, sent };
}

test('uploads a photo with the server field names and reads a plain-text reply', async () => {
  const { api, fetchImpl, sent } = setup(() => reply('/abc.jpg'));
  const append = jest.spyOn(FormData.prototype, 'append').mockImplementation(() => {});
  const image = { name: 'image.jpg' } as unknown as Blob;

  await expect(
    uploadPhoto(api, { image, filename: 'image.jpg', locationId: 7, uploadId: 99 }, fetchImpl),
  ).resolves.toBe(`${SERVICE}/temp_pictures/abc.jpg`);

  expect(append.mock.calls).toEqual([
    ['upload_type', 'pictures'],
    ['image', image, 'image.jpg'],
    ['matchingid', '7'],
    ['unique_upload_id', '99'],
  ]);
  expect(sent()).toMatchObject({ url: 'location/upload', method: 'POST' });
  const headers = fetchImpl.mock.calls[0][1]?.headers;
  expect(headers).toEqual({ Authorization: 'token' });
  append.mockRestore();
});

test('rotates, deletes and saves uploaded photos', async () => {
  const url = `${SERVICE}/temp_pictures/abc.jpg`;
  const { api, fetchImpl, sent } = setup((requested) =>
    reply(requested.endsWith('save_images') ? [{}] : JSON.stringify(`${url}?timestamp=1`)),
  );

  const rotated = await rotatePhoto(api, url, fetchImpl);
  await deletePhoto(api, rotated);
  await savePhotos(api, 7, [rotated]);

  expect(rotated).toMatch(/abc\.jpg\?timestamp=\d+$/);
  expect(rotated.split('?')).toHaveLength(2);
  expect(sent(0)).toEqual({
    url: 'location/rotate_image',
    method: 'POST',
    body: { upload_type: 'pictures', fileLocation: url },
  });
  expect(sent(1)).toEqual({
    url: 'location/delete_image',
    method: 'POST',
    body: { upload_type: 'pictures', fileLocation: rotated },
  });
  expect(sent(2)).toEqual({
    url: 'location/save_images',
    method: 'POST',
    body: { upload_type: 'pictures', files: [rotated], matchingid: '7' },
  });
  // Fewer records than files means something was not saved.
  await expect(savePhotos(api, 7, [url, url])).rejects.toThrow('Not every photo');
});

test('sends reports and new places, longitude first', async () => {
  const { api, sent } = setup(() => reply(12));

  await sendReport(api, 7, 'The entrance is closed');
  await expect(
    createLocation(api, {
      name: 'Test bunker',
      description: 'Behind the dune',
      latitude: 52.5,
      longitude: 4.25,
      war: 'WWII',
      builder: 'de',
      type: '',
    }),
  ).resolves.toBe(12);

  expect(sent(0)).toEqual({
    url: 'location/new_report',
    method: 'POST',
    body: { message: 'The entrance is closed', updateid: 7 },
  });
  expect(sent(1)).toEqual({
    url: 'location/new_location',
    method: 'POST',
    body: {
      name: 'Test bunker',
      description: 'Behind the dune',
      coordinates: [4.25, 52.5],
      war: 'WWII',
      builder: 'de',
      soorticon: '',
    },
  });
});

test('sends a drawn line in the format of the admin tool', async () => {
  const { api, sent } = setup(() => reply(13));

  await createLocation(api, {
    name: 'Old trench',
    description: 'Along the dike',
    latitude: 52.5,
    longitude: 4.25,
    war: 'WWI',
    builder: 'nl',
    type: '',
    drawing: {
      points: [
        { latitude: 52.4, longitude: 4.2 },
        { latitude: 52.6, longitude: 4.3 },
      ],
      widthMetres: 15,
      color: '#0077be',
    },
  });

  expect(sent(0).body).toMatchObject({
    coordinates: [4.25, 52.5],
    coordinatesPoly: '[[4.2,52.4],[4.3,52.6]]',
    polylinewidth: 15,
    polylinestyle: '#0077be',
  });
});

test('only adds a visit the account does not have yet', async () => {
  const { api, fetchImpl, sent } = setup((url) =>
    reply(url.endsWith('get_visited') ? [{ updateid: 3 }] : {}),
  );
  const date = new Date('2026-05-01T10:00:00Z');

  await setVisited(api, 3, date);
  await Promise.all([setVisited(api, 7, date), setVisited(api, 7, date)]);
  await setVisited(api, 7, date);

  expect(fetchImpl).toHaveBeenCalledTimes(2);
  expect(sent(0)).toMatchObject({ url: 'user/get_visited', method: 'GET' });
  expect(sent(1)).toEqual({
    url: 'user/set_visited',
    method: 'POST',
    body: [{ id: 7, date: date.toISOString(), type: 'location', mode: 'manual' }],
  });
});

test('reports a failed visit so it can be retried', async () => {
  let fail = true;
  const { api, fetchImpl } = setup((url) =>
    reply([], url.endsWith('set_visited') && fail ? 500 : 200),
  );

  await expect(setVisited(api, 7)).rejects.toThrow('500');
  fail = false;
  await setVisited(api, 7);

  expect(fetchImpl).toHaveBeenCalledTimes(3);
});

test('reads contribution lists from their endpoints, as plain text', async () => {
  const place = {
    id: 7,
    updatenaam: '<b>Post</b>',
    updatedir: 'items/1/u-7/',
    firstImage: 'a b.jpg',
  };
  const { api, sent } = setup((url) => {
    if (url.endsWith('reports/list')) {
      return reply([{ id: 1, updateid: 7, message: 'Hi<br>there', status: 2 }, { id: 'bad' }]);
    }
    if (url.endsWith('list_pictures')) {
      return reply([
        { updateid: 7, dir: 'u/1.jpg', value: 0 },
        { updateid: 7, dir: 'u/2.jpg', value: 1 },
      ]);
    }
    return reply(url.endsWith('pictures') ? [{ updateid: 7, dir: 'u/3.jpg' }] : [place]);
  });

  await expect(listReports(api)).resolves.toMatchObject([
    { locationId: 7, message: 'Hi\nthere', status: 2 },
  ]);
  const pending = await listSubmittedPhotos(api);
  await listSubmittedLocations(api);
  const [added] = await listNewLocations(api);
  const [photo] = await listNewPhotos(api);

  expect(pending.map((p) => p.url)).toEqual([`${SERVICE}/temp_pictures/u/1.jpg`]);
  expect(added).toMatchObject({
    name: 'Post',
    imageUrl: `${SERVICE}/images/items/1/u-7/a%20b.jpg`,
  });
  expect(photo.url).toBe(`${SERVICE}/images/u/3.jpg`);
  expect([0, 1, 2, 3, 4].map((i) => sent(i).url)).toEqual([
    'reports/list',
    'reports/list_pictures',
    'reports/list_locations',
    'new_uploaded_locations',
    'new_uploaded_pictures',
  ]);
});

test('a new place needs a valid position, texts and every choice', () => {
  const draft = {
    latitude: '52,5',
    longitude: '4.25',
    name: 'Test bunker',
    description: 'Behind the dune',
    war: 'WWII',
    builder: 'de',
    type: '',
  };

  expect(checkDraft(draft).place).toMatchObject({ latitude: 52.5, longitude: 4.25, type: '' });
  expect(
    checkDraft({ ...draft, latitude: '91', longitude: '', name: ' abc ', war: null }).missing,
  ).toEqual(['position', 'name', 'war']);
});
