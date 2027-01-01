# Map imagery: aerial photos, infrared and height relief

The map layers card, opened with the layers button, switches in one tap between the satellite map, the day and night road maps, Dutch aerial photos per year and infrared photos. It also adds LiDAR height shading, a 3D view, sizes on the map and hiding the places. The aerial photos are **not** live or satellite images.

Checked on 1 January 2027.

## Source

- RGB WMTS: <https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0?SERVICE=WMTS&REQUEST=GetCapabilities>
- RGB WMS: <https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0?SERVICE=WMS&REQUEST=GetCapabilities>
- PDOK announcement of the 2026 photos: <https://www.pdok.nl/-/hoge-resolutie-luchtfoto-2026-nu-beschikbaar-bij-pdok>
- Datasets, downloads and licence: <https://www.beeldmateriaal.nl/dataroom>
- PDOK conditions for users: <https://www.pdok.nl/pdc-afnemers-van-data>
- [Perceelloep](https://perceelloep.nl/handleiding/basiskaarten) uses the same PDOK orthophoto mosaics.

## Layers used

| Choice in the app | WMTS layer | Resolution | Max zoom |
| --- | --- | --- | --- |
| Latest | `Actueel_orthoHR` (the 2026 mosaic on the date above) | 8 cm or finer | 20 |
| 2021–2026 | `<year>_orthoHR` | 8 cm; 5 and 8 cm from 2025 | 20 |
| 2016–2020 | `<year>_ortho25` | 25 cm | 19 |

"Latest" follows PDOK, which points `Actueel` layers at the newest nationwide photos, so the app does not name its year.

Infrared uses the separate `luchtfotocir` service; years without infrared photos are disabled in the card.

Not used: `Actueel_ortho25` (still 2025), `2026_quickortho25` (blank where tested, in Amsterdam) and `<year>_ortho25` for years that have a sharper layer.

The list lives in `src/features/map/aerial.ts`. Add a year there each autumn, after checking the capabilities.

## Tiles

- Matrix set `EPSG:3857` (the same grid as `OGC:1.0:GoogleMapsCompatible`), 256 px, levels `00`–`21`.
- URL: `https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/{layer}/EPSG:3857/{z}/{x}/{y}.jpeg`. `TileCol` is `x` and `TileRow` is `y`; unpadded level numbers are accepted.
- Format: JPEG only, for both WMTS and WMS. There is no transparency.
- Successful tiles allow caching for three days (`max-age=259200`) and any web origin.

## Attribution and licence

[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), credit [Beeldmateriaal.nl](https://www.beeldmateriaal.nl). **The app currently shows no credits at all** (the owner will add them). Add them before any release: these photos, OpenStreetMap data (ODbL), Mapbox, AHN, Mapterhorn and the Valhalla routing data all require one. The source strings are still in the code (`AERIAL_ATTRIBUTION`, `RELIEF_ATTRIBUTION`).

PDOK requires a referer header. Browsers send it; on Android and iOS the app adds it (`src/services/tile-auth.ts`).

## White areas abroad and over water

The photographed area lies within 3.17–7.49° E, 50.57–53.64° N (WMS capabilities). Where PDOK has no photo it sends **white** pixels: abroad, and in some years over open water. Web and Android make that white transparent so the map shows through:

- web: a MapLibre protocol (`src/features/map/tiles.web.ts`);
- Android: an HTTP interceptor in the local module `modules/map-tiles`.

Both follow `src/features/map/tile-processing.ts`; keep the two in step. A blank tile (1,700 bytes or less) becomes fully transparent. This rests on observed behaviour, not on a PDOK promise.

iOS has no such module yet. There the photos are drawn only when the zoom-14 tile under the map centre is not blank, so white can show near the border.

New mosaics appear about once a year; the high-resolution flight is in early spring. A year is not the date of the photo at a given spot. The 2016–2020 layers can look quite different (season, light) from the spring photos.

## LiDAR relief

Hillshading drawn by the map from height tiles, above the photos and below names and places.

| Zoom | Heights | Where |
| --- | --- | --- |
| Below 14 | [Mapterhorn](https://mapterhorn.com/attribution) terrain tiles | Worldwide |
| 14 and up | [AHN](https://www.ahn.nl) 0.5 m bare ground (DTM) or surface (DSM), from PDOK's WCS | Netherlands, web and Android |

AHN heights are turned into tiles on the device by the same code paths as above. Gaps (water, and buildings in the ground model) are filled from their surroundings. Outside AHN the terrain tiles are used.

The light can be moved or turned, the relief shown alone on a plain background, and places hidden.

## 3D view

Available with any background.

| | Web | Android and iOS |
| --- | --- | --- |
| View leans | Yes | Yes |
| Buildings at their height (from zoom 14, Mapbox or OpenMapTiles data) | Yes | Yes |
| Raised terrain, at true scale | Yes | No: the released MapLibre Native has none yet |

Markers and photos lie flat on the ground; names stay upright.

## Web and native

| | Web (MapLibre GL JS) | Android and iOS (MapLibre Native) |
| --- | --- | --- |
| Layer change | Source and layer replaced; map kept | New `RasterSource` per year; map kept |
| Position in the stack | Beneath the first basemap label | Same, with `beforeId` |
| Bounds on the source | Yes | Not offered by the library |
| Referer | Set by the browser | Added to map requests |

If the centre tile cannot be fetched, a banner offers a retry, and reconnecting retries by itself. Single failed tiles leave the basemap visible.

Without a Mapbox token the open satellite basemap also shows the latest mosaic from zoom 11, without the blank-tile check.

## Limits and offline use

- The app does not download or store photos for offline use. Only ordinary renderer and browser caching applies, which guarantees nothing.
- PDOK requires bulk users to use its Atom download service instead of the tile service. The open licence does not give unlimited use of the public service, and PDOK publishes no request limit.
- Offline imagery would need the downloadable mosaics (for example through <https://basisdata.nl/hwh-portal/download/index.html>) and our own tiling and storage.
- A wide release with heavy use should ask PDOK first, or serve its own copy.
