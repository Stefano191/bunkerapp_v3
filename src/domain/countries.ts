/**
 * Every country the app can show: as who built a place, where it is, or where to send
 * an order. The names and the server's list come from scripts/update-countries.js; the
 * app adds what the server has listed since.
 */
import type { TFunction } from 'i18next';

import data from './countries.data.json';
import aliases from './country-aliases.json';

/** Codes with translations of their own, shared with the web app. */
const TRANSLATED: Record<string, string> = {
  de: 'Duitsland',
  nl: 'Nederland',
  fr: 'Frankrijk',
  be: 'België',
  gb: 'Engeland',
  'gb-sct': 'Schotland',
  us: 'Amerika',
  ca: 'Canada',
  pl: 'Polen',
  ru: 'Rusland',
  it: 'Italië',
  cz: 'Tsjechië',
  at: 'Oostenrijk',
  ch: 'Zwitserland',
  dk: 'Denemarken',
  no: 'Noorwegen',
  se: 'Zweden',
  fi: 'Finland',
  es: 'Spanje',
  pt: 'Portugal',
  hu: 'Hongarije',
  ro: 'Roemenië',
  bg: 'Bulgarije',
  gr: 'Griekenland',
  tr: 'Turkije',
  lu: 'Luxemburg',
  lv: 'Letland',
  lt: 'Litouwen',
  ee: 'Estland',
  sk: 'Slowakije',
  si: 'Slovenië',
  hr: 'Kroatië',
  rs: 'Serbia',
  ua: 'Oekraïne',
  by: 'Wit-Rusland',
  ie: 'Ierland',
  ddr: 'Oost Duitsland (DDR)',
  jp: 'Japan',
  au: 'Australie',
  nz: 'Nieuw Zeeland',
  navo: 'NAVO',
  jood: 'Joodse gemeenschap',
  cn: 'China',
  aw: 'Aruba',
  ba: 'Bosnië and Herzegovina',
  me: 'Montenegro',
  mk: 'North Macedonië',
  ma: 'Morocco',
  ly: 'Libië',
  id: 'Indonesië',
  yu: 'Joegoslavië',
  al: 'Albanië',
  my: 'Maleisië',
  md: 'Moldavië',
  tn: 'Tunesië',
  ge: 'Georgië',
  cy: 'Cyprus',
  ph: 'Filipijnen',
  kr: 'Zuid-Korea',
  mc: 'Monaco',
  za: 'Zuid-Afrika',
  il: 'Israël',
  eg: 'Egypte',
  cw: 'Curacao',
  sr: 'Suriname',
  mt: 'Malta',
};

/** Other codes that old records use. */
const SAME_AS: Record<string, string> = { en: 'gb', uk: 'gb' };

export const UNKNOWN_COUNTRY = 'onbekend';

const names: Record<string, string[]> = data.names;
const aliasCodes: Record<string, string> = aliases;

export const canonicalCountry = (code: string) => SAME_AS[code] ?? code;

/** Ignores accents, spaces and punctuation, so different spellings compare equal. */
export const plainName = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f\s\-'’.()]/g, '')
    .toLowerCase();

function nameIn(code: string, language: string): string | undefined {
  const at = data.languages.indexOf(language);
  return names[code]?.[at >= 0 ? at : data.languages.indexOf('en')];
}

export function countryLabel(code: string, t: TFunction, language: string): string {
  const known = canonicalCountry(code);
  const key = known === UNKNOWN_COUNTRY ? known : TRANSLATED[known];
  if (key) return t(`location_flag_countries.${key}` as 'location_flag_countries.onbekend');
  return nameIn(known, language) ?? code;
}

/** What a search for a country is compared with; some have more than one name. */
export const countrySearchText = (code: string, label: string, language: string) =>
  plainName(`${label} ${nameIn(code, language) ?? ''}`);

let byName: Map<string, string> | undefined;

export function countryOfName(name: string): string | undefined {
  if (!byName) {
    byName = new Map(Object.entries(aliasCodes));
    // English and Dutch first: the server's languages.
    for (const language of ['en', 'nl', ...data.languages]) {
      for (const code of Object.keys(names)) {
        const key = plainName(nameIn(code, language)!);
        if (!byName.has(key)) byName.set(key, code);
      }
    }
  }
  return byName.get(plainName(name));
}

/** The country a text such as "Fort · Arnhem, Nederland" ends in. */
export const countryOfPlace = (place: string) => countryOfName(place.split(/[,·]/).pop()!);

export type ServerCountry = { countryname: string; countrynameen: string; iso_code: string };

/** The same rules as `codeOf` in scripts/update-countries.js. */
export function codeOfServerCountry(row: ServerCountry): string | undefined {
  const rowNames = [row.countrynameen, row.countryname].map(plainName);
  const alias = rowNames.map((name) => aliasCodes[name]).find(Boolean);
  if (alias) return alias;
  const iso = canonicalCountry(row.iso_code.toLowerCase());
  if (names[iso]) return iso;
  return rowNames.map(countryOfName).find(Boolean);
}

let builders: readonly string[] = [...new Set([...Object.keys(TRANSLATED), ...data.listed])];
const listeners = new Set<() => void>();

/** The countries (and a few groups) that can be chosen as builder of a place. */
export const builderStore = {
  get: () => builders,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  add(rows: readonly ServerCountry[]) {
    const found = rows.map(codeOfServerCountry).filter((code): code is string => !!code);
    const next = [...new Set([...builders, ...found])];
    if (next.length === builders.length) return;
    builders = next;
    listeners.forEach((listener) => listener());
  },
};
