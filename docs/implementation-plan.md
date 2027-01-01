# Plan

## Verification so far

| Area | Web (desktop and phone width) | Android emulator | iOS |
| --- | --- | --- | --- |
| Demo map, filters, details | Browser checks | Map and sheet rendered | Not built |
| Sign in and live map | Browser checks | Sign in, markers, search, selection | Not built |
| Read-only account screens | All screens loaded with real data | Not opened | Not built |
| Writes: upload, report, new location, visit, profile, order | Mocked tests only; new location filled in but not sent | New location filled in but not sent | Not built |
| GPS guidance, camera, photo picker | Not tried | Checked with simulated positions and a fake upload server | Not built |
| Turn-by-turn navigation | Hands over to a maps service | Simulated drive and walk, voice with screen off, rerouting | Not built |
| Translations | Every language checked for missing keys and clipped labels | Dutch | Not built |
| Movable panels, add-location picker | Desktop checked | Phone picker and form checked | Not built |
| Dutch aerial photos, LiDAR, 3D | Desktop and phone width | Photos, relief, 3D, hiding places | Not built |
| Drawing and editing a new location | Desktop and phone width, not sent | Drawn and edited, not sent | Not built |
| Popups over the map, menu, places nearby, address search | Desktop and phone width | Checked | Not built |

iOS needs Xcode, which was not installed. Spoken guidance with the screen off will likely also need the iOS `audio` background mode.

## Milestones

1. **Verify writes safely.** Run against a staging server or a test account. Done when upload, report, new location, visit, profile edit and a test order each produce the same record as the old app.
2. **iOS build.** Done when sign-in and the live map work on an iPhone.
3. **Device pass.** Done when a real drive and walk with navigation, camera upload and permission denial are checked on an Android phone and iPhone.
4. **Release setup.** Real application ID, signing, a restricted Mapbox token, our own routing server, the Play Store location declaration, web hosting as described in [architecture.md](architecture.md).
5. **Translation review.** Done when native speakers have checked the new texts in `src/i18n/locales`.
6. **Offline.** Done when a chosen region's map and places open in flight mode.
7. **Remaining parity.** 3D models.
