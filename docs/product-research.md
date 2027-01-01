# Product research

Researched 31 December 2026. Sources, referred to by letter below:

- **A** — website: <https://historicalwartracker.nl/>
- **B** — App Store: <https://apps.apple.com/us/app/historical-war-tracker/id1436695391>
- **C** — Google Play: <https://play.google.com/store/apps/details?id=com.haagsebunkerploeg.stefano.bunkerapp2>
- **D** — terms of use, linked from A: <https://historicalwartracker.nl/Voorwaarden%20&%20Privacy%20Policy.docx>
- **E** — the existing web app, <https://bunkerapp.nl/>, explored read-only with the owner's account (admin and chat excluded)
- **F** — the owner's source of that web app (`web-master`) and its shared package (`bunkerapp_package`)

## Confirmed by evidence

| Capability | Source | Evidence | In this app |
| --- | --- | --- | --- |
| Interactive map of historical locations | A, E, F | 196,647 places shown in the app statistics on the day of research | Yes |
| Categories and periods | E, F | Types: present, demolished, museum, monument; 13 war periods; builder country | Yes |
| Search by place, name, area | E, F | Location name search and address search | Name search; address search not ported |
| Filters and map layers | E, F | Type, war, builder and visited filters; four map styles | Yes |
| Details, photos, sources | E | Information, area and photo tabs | Yes (the source is the record itself) |
| Areas and boundaries | F | Polygon and area-name tile layers | Yes |
| GPS position and distance | A, B, F | "Adaptive distance tracking", GPS route on the map | Yes, foreground only |
| External navigation | B, C | "Built-in navigation / or Google Maps" | Yes, plus turn-by-turn navigation on phones |
| Visited locations | A, E | "Mark locations as visited" | Yes |
| User submissions | A, F | New location and photo upload, error reports | Yes |
| Accounts | D, E | Registration required; one device at a time | Sign in, register, reset password |
| Languages | A, F | "21+ languages" | Yes, 21 languages; server content stays as written |
| Bunker drawings | A, E | Standard-type drawings with specifications | Yes |
| 3D bunker models | A, F | A few glTF models | No |
| Augmented reality view | F | AR screen based on AR.js | No |
| Spoken place names | F | Speech on selection | Yes |
| Webshop | E, F | Books and tools with cart and checkout | Yes |
| News, support, team, high scores | E, F | | Yes |
| Offline use | E (FAQ) | Partly: places already opened remain available | Partly, see architecture |
| Community chat | A, E, F | | Excluded on request |
| Price and licence | A, B | One-off purchase, lifetime updates (US $12.99 on the App Store) | No purchase flow |

## Inferred, needing validation

- Response formats of write endpoints (uploads, reports, orders, profile) are taken from the old client. They have **not** been exercised against a server.
- The server treats an empty shopping cart as HTTP 404 (observed once).
- Marking a visit cannot be undone on the server; no endpoint for it was found in the client.
- Session tokens appear to be valid for about 2000 days. Whether changing a password revokes them is unknown.

## Proposed improvements (not existing features)

- Favourites stored on the device, separate from visited.
- Separate "Visiting today" access information with a last-verified date.
- Desktop layout with floating panels and keyboard shortcuts.
- Downloadable offline regions.
- Personal notes (modelled, no screen yet).

## Open questions for the owner

1. Which map imagery licence applies? The current web app requests Google satellite tiles directly, which Google's terms do not allow outside their SDKs. This app substitutes Mapbox satellite.
2. Are contributor photos licensed for redistribution? No licence is stored per photo.
3. Should the app sell access (in-app purchase), or check an existing entitlement?
4. Should the server add a shorter token lifetime with revocation?
