import type { z } from 'zod';

import type { BunkerType } from '@/domain/bunker-type';
import { WAR_CODES } from '@/domain/live-map';
import {
  PERIODS,
  type Category,
  type Coordinates,
  type HistoricalLocation,
  type Period,
} from '@/domain/location';
import { i18n } from '@/i18n/instance';

import type { bunkerTypeSchema, locationResponseSchema } from './schemas';

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export const decodeEntities = (value: string) =>
  value.replace(/&(#x?[0-9a-f]+|\w+);/gi, (match, entity: string) => {
    if (entity[0] !== '#') return ENTITIES[entity.toLowerCase()] ?? match;
    const code =
      entity[1].toLowerCase() === 'x'
        ? parseInt(entity.slice(2), 16)
        : parseInt(entity.slice(1), 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });

/** The API returns HTML fragments. They are reduced to plain text, never rendered. */
export function htmlToText(html: string): string {
  const stripped = html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<\s*(br|\/p|\/div|\/li)[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    // Machine translation split some entities as "& nbsp;".
    .replace(/&\s+nbsp;/gi, ' ');
  return decodeEntities(stripped)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/;

/** Descriptions are often stored base64-encoded; anything else is returned unchanged. */
export function decodeStoredText(value: string): string {
  const packed = value.trim();
  if (packed.length < 8 || packed.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(packed)) {
    return value;
  }
  let bytes: string;
  try {
    bytes = atob(packed);
  } catch {
    return value;
  }
  let text: string;
  try {
    text = decodeURIComponent(
      Array.from(bytes, (c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`).join(''),
    );
  } catch {
    // Not UTF-8. Accept Latin-1 only when it reads like text, not like a plain word.
    if (!/[ <]/.test(bytes)) return value;
    text = bytes;
  }
  return CONTROL_CHARACTERS.test(text) ? value : text;
}

/** Parses the API's "latitude, longitude" strings. */
export function parseCoordinates(value: string): Coordinates | null {
  const parts = value.split(',').map((p) => p.trim());
  if (parts.length !== 2 || parts.some((p) => p === '')) return null;
  const [latitude, longitude] = parts.map(Number);
  if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) return null;
  return { latitude, longitude };
}

export const LIVE_ID_PREFIX = 'hwt-';
export const toLiveId = (id: number | string) => `${LIVE_ID_PREFIX}${id}`;
export function fromLiveId(id: string): number | null {
  if (!id.startsWith(LIVE_ID_PREFIX)) return null;
  const n = Number(id.slice(LIVE_ID_PREFIX.length));
  return Number.isInteger(n) && n > 0 ? n : null;
}

const prettyName = (name: string) => name.replace(/_/g, ' ').replace(/\/$/, '').trim();

export function areaNameOf(menuName: string | undefined): string | undefined {
  return menuName ? prettyName(menuName) || undefined : undefined;
}

const periodsOf = (war: string): Period[] => PERIODS.filter((p) => WAR_CODES[p].includes(war));

const categoryOf = (icon: string): Category =>
  icon === 'museum' ? 'museum' : icon === 'monument' ? 'memorial' : 'site';

export function toBunkerType(
  raw: z.infer<typeof bunkerTypeSchema>,
  imageUrl: (path: string) => string,
): BunkerType {
  const value = (s: string) => htmlToText(s) || undefined;
  return {
    id: String(raw.id),
    name: value(raw.typeL) ?? raw.name,
    series: value(raw.soortbouwsterkte),
    purpose: value(raw.functieL),
    originalName: value(raw.duitsefunctieL),
    crew: value(raw.bemanningL),
    rooms: value(raw.ruimtesL),
    wallStrength: value(raw.bouwsterkteL),
    concrete: value(raw.massaL),
    numberBuilt: value(raw.aantalgebouwdL),
    builtFrom: value(raw.gebouwdvanafL),
    builtIn: value(raw.gebouwdinL),
    description: value(decodeStoredText(raw.tekstEN)) ?? value(decodeStoredText(raw.tekst)),
    drawingUrl: raw.image ? imageUrl(raw.image) : undefined,
    thumbnailUrl: raw.imagesmall ? imageUrl(raw.imagesmall) : undefined,
    knownSites: raw.aantalDB,
    demolishedSites: raw.aantalDBbroken,
  };
}

export function toLocation(
  raw: z.infer<typeof locationResponseSchema>,
  urls: { image: (path: string) => string; page: (id: number) => string },
): HistoricalLocation {
  const record = raw.location;
  const coordinates = parseCoordinates(record.coordinates);
  if (!coordinates) throw new Error(i18n.t('app.errors.noCoordinates'));
  const directory = record.updatedir.replace(/\/?$/, '/');

  return {
    id: toLiveId(record.id),
    name: htmlToText(record.updatenaam) || i18n.t('app.common.unnamedPlace'),
    category: categoryOf(record.soorticon),
    periods: periodsOf(record.war),
    coordinates,
    // The server has Dutch and English country names.
    country:
      (i18n.language === 'nl'
        ? raw.locationCountry?.countryname || raw.locationCountry?.countrynameen
        : raw.locationCountry?.countrynameen || raw.locationCountry?.countryname) || undefined,
    locality: raw.locationCity?.cityname || undefined,
    description:
      htmlToText(decodeStoredText(record.updatetekstEN || record.updatetekst)) || undefined,
    builder: record.builder || undefined,
    condition: record.soorticon === 'broken' ? 'demolished' : 'unknown',
    sources: [{ title: i18n.t('app.source.record'), url: urls.page(record.id) }],
    photos: (raw.locationImages?.images ?? []).map((path) => {
      // The API lists paths relative to its image root; bare names belong to the record folder.
      const relative = path.includes('/') ? path : directory + path;
      return {
        id: path,
        uri: urls.image(relative.split('/').map(encodeURIComponent).join('/')),
      };
    }),
  };
}
