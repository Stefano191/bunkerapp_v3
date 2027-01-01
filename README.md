# Historical War Tracker

A rebuild of the Historical War Tracker (BunkerApp) client for Android, iOS and the browser. Administration and chat are not included.

The app requires a BunkerApp account and uses the existing server. Signed out, only sign-in, registration and password reset are reachable.

> Uploads, reports, new locations, visits, profile changes and orders are written to the real server.

## Set up

Needs Node.js 22.13 or newer.

```bash
git submodule update --init   # translations shared with the services
npm install
cp .env.example .env          # add your public Mapbox token
```

Without `EXPO_PUBLIC_MAPBOX_TOKEN` the app uses an open basemap. Never put secret values in `EXPO_PUBLIC_` variables.

## Run

MapLibre is a native module, so Expo Go cannot run the app.

```bash
npm run web       # browser
npm run android   # needs JDK 17+ (found automatically) and the Android SDK
npm run android -- --variant release   # how the app really performs, without developer tools
npm run ios       # needs macOS with Xcode
```

## Using it

- **Desktop:** drag a panel by its title bar to dock it left or right; the arrow collapses it. Press `/` to search, Escape to step back.
- **Phone:** drag the bottom panel from anywhere; Android's back button closes panels before it leaves the app.
- **New place:** tap the pin button on the map, drag the pin that appears (or tap the map) until it is right, then fill in the steps. Nothing is sent until you press the last button.
- **Navigation (phones):** open a place, tap **Navigate**, pick car, bike or walk, then **Start**. Voice guidance continues with the screen off, and the last stretch to places off the road is shown with a direction arrow.
- **Photos:** tap any photo to see it full screen. Photos you choose for a place stay on the device until you press Submit; the pencil on each opens the editor (crop, rotate, filters, drawing, hiding faces and number plates, size). In a browser you can also drag files onto the page.

## Check

```bash
npm run typecheck
npm run lint
npm test
npm run build:web
```

## Publish the web app

`npm run build:web`, then upload everything in `dist/` (including the hidden `.htaccess`) to any folder of your website. The server must allow that website's address; see [web deployment](docs/architecture.md#web-deployment).

## Documentation

- [Product research](docs/product-research.md)
- [Scope](docs/mvp-scope.md)
- [Architecture](docs/architecture.md)
- [Plan and verification status](docs/implementation-plan.md)
