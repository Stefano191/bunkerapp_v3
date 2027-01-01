# Scope

## Built

- Map with the server's styles and tile layers, search by name, address or coordinates with history, places nearby with distances, filters, measuring and place details.
- Every other page opens as a popup over the map; the menu can show only icons or be hidden.
- Dutch aerial photos per year since 2016, infrared, LiDAR relief and a 3D view ([aerial-imagery.md](aerial-imagery.md)).
- GPS position, distance, hand-off to a maps app; on the web, a walking line to a place.
- Turn-by-turn navigation on Android and iOS by car, bike or on foot, with voice, rerouting and guidance while the screen is off.
- Favourites (device) and visited (device and account).
- Photo upload, new location (a pin, line or area on the map; lines and areas need server support, see [architecture.md](architecture.md)), error report, contributions, new uploads.
- Sign in, registration, password reset, profile, settings.
- Drawing library, news, support pages, webshop.
- Sign-in required for everything except registration and password reset.
- All 21 languages of the web app, including the app's own screens and system permission dialogs.

"Built" means implemented. See [implementation-plan.md](implementation-plan.md) for what has been verified.

## Later

- Offline map regions and offline place records.
- Personal notes and syncing of favourites (needs server support).
- Review of the new translations by native speakers.
- 3D bunker models and augmented reality.
- Push notifications.
- In-app purchase or licence check.
- Offline routing, speed limits, traffic and lane guidance.

## Excluded

- Administration.
- Chat.
- Location tracking outside navigation, and geofencing.
