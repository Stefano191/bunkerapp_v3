import { z } from 'zod';

/**
 * Lenient schemas for the existing bunkerapp.nl API: only the fields this client
 * reads, with tolerant types, so unrelated backend changes do not break it.
 */
const text = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((v) => (v === null || v === undefined ? '' : String(v)));
const count = z.coerce.number().catch(0);

export const serverCountriesSchema = z.array(
  z.object({ countryname: text, countrynameen: text, iso_code: text }),
);

export const searchSchema = z.array(
  z.object({
    id: z.number(),
    updatenaam: text,
    coordinates: text,
    soorticon: text,
    cityname: text,
    countryname: text,
  }),
);

/** Places around a point, which carry what the map filters on. */
export const aroundSchema = z.array(
  searchSchema.element.extend({ war: text, builder: text, pictures: count }),
);

export const bunkerTypeSchema = z.object({
  id: z.number(),
  name: text,
  soortbouwsterkte: text,
  tekst: text,
  tekstEN: text,
  image: text,
  imagesmall: text,
  typeL: text,
  functieL: text,
  duitsefunctieL: text,
  bemanningL: text,
  ruimtesL: text,
  bouwsterkteL: text,
  massaL: text,
  aantalgebouwdL: text,
  gebouwdvanafL: text,
  gebouwdinL: text,
  aantalDB: z.coerce.number().optional().catch(undefined),
  aantalDBbroken: z.coerce.number().optional().catch(undefined),
});

export const locationResponseSchema = z.object({
  location: z.object({
    id: z.number(),
    updatenaam: text,
    updatedir: text,
    updatetekst: text,
    updatetekstEN: text,
    war: text,
    builder: text,
    coordinates: text,
    soorticon: text,
  }),
  locationMenu: z.object({ menunaam: text }).nullish().catch(null),
  locationCity: z.object({ cityname: text }).nullish().catch(null),
  locationCountry: z.object({ countryname: text, countrynameen: text }).nullish().catch(null),
  locationInformation: z
    .object({ information: z.array(bunkerTypeSchema).catch([]) })
    .nullish()
    .catch(null),
  locationImages: z
    .object({ images: z.array(z.string()).catch([]), numberOfImages: count })
    .nullish()
    .catch(null),
});

export const nearbySchema = z.object({
  within5km: count,
  within10km: count,
  within25km: count,
  within100km: count,
});

export const newsSchema = z.array(
  z.object({
    id: z.number(),
    title: text,
    title_en: text,
    message: text,
    message_en: text,
    timestamp: text,
    username: text,
  }),
);

export const userStatsSchema = z.object({
  uploaded_pictures: z.array(z.unknown()).catch([]),
  uploaded_locations: z.array(z.unknown()).catch([]),
  locations_viewed: z.array(z.unknown()).catch([]),
  locations_visited: z
    .array(
      z.object({ updateid: z.number(), updatenaam: text, cityname: text, countryname: text }),
    )
    .catch([]),
});

export const appStatsSchema = z.object({
  numbers: z.object({ total_locations: count, total_pictures: count }),
});

export const serverStyleSchema = z.looseObject({
  sources: z.record(z.string(), z.record(z.string(), z.unknown())),
  layers: z.array(z.record(z.string(), z.unknown())),
});

export const bubbleSchema = z.array(
  z.object({ id: z.number(), coordinates: text, image: text, drawing: text }),
);
