# Architecture

Expo SDK 58, React Native 0.88, Expo Router, strict TypeScript. One codebase for Android, iOS and web.

## Folders

| Path | Contents |
| --- | --- |
| `src/app` | Routes only; everything in `src/app/(app)` requires sign-in |
| `src/features` | Screens and feature components |
| `src/components` | Shared UI |
| `src/domain` | Models, filters, geometry; no React |
| `src/data` | The server client, its schemas and mappers |
| `src/state` | Session, settings, exploration and private user data |
| `src/services`, `src/storage` | Location, navigation and persistence adapters |
| `bunkerapp_package` | Git submodule shared with the existing services (translations) |

## Platform differences

Files ending in `.web.tsx` or `.native.tsx` implement one shared contract:

- Map: MapLibre GL JS on web, MapLibre React Native on Android and iOS.
- Token storage: SecureStore on devices, `sessionStorage` in a browser.

## One screen

The map is the app. Every other route renders as a popup over it (`components/popup.tsx`, applied in `app/(app)/_layout.tsx`): a card on wide screens, the full screen on phones. Escape, the close button and Android's back button return to the map, which keeps its state. Links still have their own address.

The menu (`components/app-menu.tsx`) is a side rail on wide screens and a bar under the map on phones, on every platform. It can show names, only icons, or be hidden; the choice is a device setting. On a computer it starts as icons that name themselves when hovered or tabbed into, opening over the map; elsewhere it starts with names. Its entries are in `components/menu-entries.ts`.

## Explore
The explore screen has a desktop layout (900 px and wider) and a phone layout. Both use the same model hook, `use-explore-model.ts`.

On desktop the panels live in a dock (`features/panels`): they can be dragged left or right, collapsed, and are only as tall as their content. The arrangement is stored on the device.

Adding a place (`features/add-place`) happens on the explore map, then a panel (desktop) or bottom sheet (phone) asks for the rest. The position is a pin that appears by itself in the middle of the map left free by the card and warnings (`features/map/pick-area.ts`), and is then dragged or moved by tapping elsewhere. While zoomed out further than level 16 it stays at that point of the screen; from there on it is a fixed place that the map can be moved away from, and "Show pin" brings it back. On low, wide screens the card stands beside the map; or it is a line of tapped points with a width of 1–50 m, or an area of at least three tapped corners; lines and areas have a kind (road or water). An area is sent like a line but with `polylinewidth` 0 and its first corner not repeated, which is how the old app tells them apart. A line is sent to `location/new_location` with its middle as `coordinates`, plus `coordinatesPoly` (a JSON string of `[longitude, latitude]` pairs), `polylinewidth` and `polylinestyle`, as the admin tool sends them. **The public endpoint must be extended to store these three fields**; until then a line may be saved as a point only, or be refused.

## Translations

The shared web translations (the submodule) are merged with `src/i18n/locales/<code>.json`, which holds this app's own texts and corrections to shared ones. English is the reference; `i18n.test.ts` fails when a language misses a key or placeholder. Permission dialogs are translated from the same files (`app.config.js`). Colours follow the web app's themes (`src/theme.ts`).

## Sign-in

The root layout guards the `(app)` group with `Stack.Protected`, so signed out every app link ends on `/sign-in`. Signing out, or a server reply of 401, removes the app screens and their state. The guard is a client-side convenience; the server enforces access to its data.

## Data flow

The client reads the existing API. Every response is validated with zod. Server HTML is reduced to text and never rendered. Places are not downloaded as a list: the server's vector tiles are drawn on the GPU and filtered there with style expressions, which is what keeps about 200,000 places responsive.

- **Opening a place** shows its name and round photo at once from what the map already knows. The slow nearby counts load separately, and full-size photos only as they scroll into view.
- **Places nearby** (the list) come from `location/nearby/search`: the 100 closest to you or to the middle of the map, asked for only while the list is on screen. The map's filters are applied to them on the device.
- **Searching** asks `location/search` for names and Mapbox for addresses (`services/geocoding.ts`, needs the token); typed coordinates work too. Choosing an address lists the places around it, which also happens by itself when no name matches. Recent searches stay on the device.
- **Round photos** (zoom 14 and up) are placed at the positions of the dots in the tiles. Each place is asked about once per session, and photos long out of view are freed.

## Map styles

`server-style.ts` converts the server's Mapbox style for MapLibre:

- tile placeholders become the tile service URLs, with the session token as `Authorization` (the bare token, no `Bearer`);
- old-style `{stops}` functions become expressions, which the native bridge requires;
- Mapbox-only properties and Google tiles are removed;
- without a Mapbox token the same overlays sit on an open basemap.

Dutch aerial photos, height relief and a 3D view can be laid over any style; see [aerial-imagery.md](aerial-imagery.md).

## Photos

Every photo opens full screen in one viewer (`features/photos/viewer.tsx`): swipe or arrows between the photos of a set, pinch, double-tap or wheel zoom, drag down to close, and Escape and arrow keys on a computer. Bunker type drawings open there too. Where a thumbnail's tap already opens a place, the photos of that place are tappable instead.

Every chosen photo can be edited before it is uploaded (`features/photos/editor`). Edits are non-destructive: they are kept with the photo and rendered from the original, so editing again starts there. [React Native Skia](https://shopify.github.io/react-native-skia/) draws both the preview and the exported JPEG (`render.ts`) and is loaded only when the editor opens. Browsers also need CanvasKit, which `scripts/copy-canvaskit.js` copies to `public/canvaskit.wasm` after install (8 MB, fetched on first use). Exports are at most 4096 px on the long side, and 1500 px wide in a browser, like other browser uploads. Skia is a native module, so devices need a new build.

Photos for a place stay on the device until Submit, which uploads and then publishes them. Chat pictures upload as soon as they are chosen; editing one replaces its temporary copy.

## Navigation

Turn-by-turn navigation is phones only, in `src/features/navigation`; browsers hand directions to a maps service.

- **Routes** come from a [Valhalla](https://valhalla.github.io/valhalla/) server (`EXPO_PUBLIC_ROUTING_URL`), which also writes the instructions in the app's language. The default is FOSSGIS's free public server, which is for light use: run your own before a wide release.
- **Guidance** (snapping to the route, next maneuver, announcements, leaving the route) is plain TypeScript in `src/domain/navigation.ts`.
- **Position** comes from an Android foreground service (iOS background location), so guidance continues with the screen off. It runs only between Start and arrival or Stop.
- **Map** is MapLibre Native. The position arrow is a fixed overlay while the camera follows, turns and tilts beneath it.
- **Places** are all drawn under the route lines, and fade while a route is being chosen or viewed whole. While driving, the nearest one within 75 m (walking), 120 m (bike) or 250 m (car) is shown in a card, ringed on the map and spoken once, never over a turn instruction.
- **Voice** is the device's own speech engine. It does not lower other audio.

## Free roaming

Exploring without a destination, in `src/features/roam`, on phones and the web. Pressing "My location" offers it (walk, bike, car or auto-detect); its address is `/navigate?roam=detect|walk|bike|car`.

- **Logic** (`roam.ts`, plain functions with tests): the target is the nearest place not skipped or reached, kept until another is clearly nearer; previous, skip and pin; reaching a place; telling walking from cycling and driving by speed; trip figures; camera and radar.
- **Places** are the 100 around you (`location/nearby/search`), asked for again after 150 m (400 m by car), with the map's filters applied.
- **Position** uses the navigation feed, so it continues with the screen off. It is paused while turn-by-turn navigation, started from the target card, is on top. In a browser, "Navigate" opens a maps service instead.
- **Map** is the explore map, given a heading, extra lines (trail and the way to the target) and a fixed overlay for your own position.
- Trips are not stored or sent anywhere; places visited on them are.

## Visits

Reaching a place counts as visiting it: while roaming, at the end of turn-by-turn navigation and while guided on the web. It is marked on the device and added to the account with `user/set_visited`, mode `gps` (the "Visited" button sends `manual`). The server cannot remove a visit, so passing faster than about 29 km/h or with a position worse than 40 m (50 m on arrival by navigation) does not count. Visits wait on the device until the server has them (`data/visit-queue.ts`), and are sent on the next start, on returning to the app or when back online.

## Chat

The old web app's chat, in `src/features/chat`, over its Socket.IO service (`/websocket_service/chat`, the bare session token as `authorization`). Events and reply shapes are in `protocol.ts`; `store.ts` holds one connection while signed in, paginated conversations, drafts and pending messages. Wide screens show the list beside the conversation; phones show one at a time.

The service refuses other web origins and browsers cannot add headers to a WebSocket, so the development server forwards the chat's polling requests with the header (`metro.config.js`); a deployed web build must be served from the same origin. Devices connect directly. `CHAT_PROXY_URL` points the development server at a local stand-in, so testing never writes to the live chat.

Push notifications are not built: they need the server to register this app's push tokens.

## Storage and sync

| Data | Where | Offline |
| --- | --- | --- |
| Favourites, visits | AsyncStorage, written in order, damaged data backed up | Yes |
| Visits | Also sent to the account | No retry queue yet |
| Settings, filters, last map view | AsyncStorage | Yes |
| Session token | SecureStore / `sessionStorage` | Yes |
| Place records and photos | In memory (images use the `expo-image` cache) | No |
| Basemap tiles | Renderer cache only | No guarantee |

A cached screen is not an offline map. Offline regions would use `OfflineManager` on devices. Check the tile provider's terms first: OpenFreeMap limits each download (3,000 tiles, 50 MB); Mapbox has its own offline terms for its SDKs.

## Web deployment

Development uses the Metro server as a proxy (`metro.config.js`).

`npm run build:web` writes `dist/`, which runs from any folder of a website. Expo only writes paths from the root of a site, so `scripts/build-web.js` rewrites them and `public/index.html` finds the folder from the address (a test checks that it knows every page). Upload all of `dist/`, including `.htaccess`, which sends reloaded and shared addresses to `index.html`; a server without Apache needs `try_files $uri $uri/ /<folder>/index.html;` in nginx instead. Do not name the folder after a page of the app, such as `chat` or `support`.

Unless it is served from bunkerapp.nl itself, the server must also accept the website's address (CORS):

1. The authentication service. Without it nobody can sign in, so nothing is usable.
2. The chat's socket, including the `authorization` header. Without it the chat does not connect.
3. Images and flags. Without it the map shows no round photos or flags.

## Trade-offs

- MapLibre instead of Mapbox GL: open and shared across web and native, but some Mapbox style features are dropped.
- The web app keeps no token across browser sessions, so users sign in again.
- The server is reused as is. A new backend was not justified; PostGIS would be worth considering if the current one is rebuilt.
