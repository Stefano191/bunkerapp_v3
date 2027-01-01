import { z } from 'zod';

const DEFAULT_MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const DEFAULT_API_URL = 'https://bunkerapp.nl';
const DEFAULT_ROUTING_URL = 'https://valhalla1.openstreetmap.de';

const schema = z.object({
  mapStyleUrl: z.url({ protocol: /^https$/ }).catch(DEFAULT_MAP_STYLE_URL),
  apiUrl: z
    .url({ protocol: /^https$/ })
    .catch(DEFAULT_API_URL)
    .transform((url) => url.replace(/\/+$/, '')),
  // Valhalla server for navigation. The default is FOSSGIS's free public one, meant
  // for light use; run your own before a wide release.
  routingUrl: z
    .url({ protocol: /^https$/ })
    .catch(DEFAULT_ROUTING_URL)
    .transform((url) => url.replace(/\/+$/, '')),
  // Public ("pk.") tokens only: secret tokens must never be shipped in an app.
  mapboxToken: z.string().startsWith('pk.').optional().catch(undefined),
});

// EXPO_PUBLIC_ values are embedded in the app bundle: never put secrets in them.
export const env = schema.parse({
  mapStyleUrl: process.env.EXPO_PUBLIC_MAP_STYLE_URL,
  apiUrl: process.env.EXPO_PUBLIC_API_URL,
  mapboxToken: process.env.EXPO_PUBLIC_MAPBOX_TOKEN,
  routingUrl: process.env.EXPO_PUBLIC_ROUTING_URL,
});
