import { flagSource } from '@/components/flag';
import { createRemoteApi } from '@/data/remote/api';
import { builderStore, codeOfServerCountry, countryLabel, countryOfPlace } from '@/domain/countries';
import data from '@/domain/countries.data.json';
import { i18n } from '@/i18n/instance';

const row = (countryname: string, countrynameen: string, iso_code = '') => ({
  countryname,
  countrynameen,
  iso_code,
});

it('recognises the server’s spellings', () => {
  const codes = [
    row('Engeland', 'England', 'UK'),
    row('Schotland', 'Scotland'),
    row('Egpyte', 'Egypt'),
    row('Ierland', ' Ireland'),
    row('Albanië', 'albanie'),
    row('Bermuda eilanden', 'Bermuda eilanden'),
    row('Nederland', '', 'nl'),
  ].map(codeOfServerCountry);
  expect(codes).toEqual(['gb', 'gb-sct', 'eg', 'ie', 'al', 'bm', 'nl']);
});

it('has a flag and a name for every builder', () => {
  const t = i18n.getFixedT('de');
  for (const code of builderStore.get()) {
    expect([code, flagSource(code) !== undefined]).toEqual([code, true]);
    expect(countryLabel(code, t, 'de')).not.toBe(code);
  }
  expect(builderStore.get()).toEqual(expect.arrayContaining(data.listed));
});

it('finds the country a place ends in', () => {
  expect(countryOfPlace('Bunker · Arnhem, Nederland')).toBe('nl');
  expect(countryOfPlace('Bunker · België')).toBe('be');
  expect(countryOfPlace('Arnhem')).toBeUndefined();
});

it('adds a newly listed country once', () => {
  expect(builderStore.get()).not.toContain('fj');
  const changed = jest.fn();
  const stop = builderStore.subscribe(changed);
  builderStore.add([row('Fiji', 'Fiji')]);
  builderStore.add([row('Fiji', 'Fiji')]);
  stop();
  expect(builderStore.get()).toContain('fj');
  expect(changed).toHaveBeenCalledTimes(1);
});

it('asks for the list with the session, and never signs out over it', async () => {
  const onUnauthorized = jest.fn();
  const fetchImpl = jest.fn(async () => new Response('', { status: 401 }));
  const api = createRemoteApi({
    baseUrl: 'https://api.test',
    token: 'token',
    onUnauthorized,
    fetchImpl,
  });
  await expect(api.countries()).rejects.toThrow();
  expect(fetchImpl).toHaveBeenCalledWith('https://api.test/location_service/api/location/countries', {
    headers: { Authorization: 'token' },
  });
  expect(onUnauthorized).not.toHaveBeenCalled();
});
