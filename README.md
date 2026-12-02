# FlightOps v0.0.2d.4c
 
## GitHub Pages
For a free GitHub account the repository must be public to enable Pages. Do not change visibility without owner consent. Settings > Pages > Build and deployment > Source: GitHub Actions. Run the FlightOps Pages workflow from Actions, then use the deployment URL shown by GitHub. All game data stays on device; the source and page are publicly accessible if the repo is public. Do not commit save files or secrets.
 
## Time zone update
Fixed UTC offsets from UTC-12:00 to UTC+14:00, including currently used fractional offsets, are selectable. Existing named airport zones remain compatible and follow daylight saving. The save format remains v0.0.1 / schema 1. UTC clock shows time and date separately.

## Acceptance checks on iPhone
1. Overview: verify local storage ready and UTC / airport time.
2. Settings: rename airline and change timezone; reload and check persistence.
3. Developer: pause, advance one hour/day, resume, return to real time.
4. Close and reopen: a running clock advances with elapsed device time; a paused clock stays frozen.
5. Export backup to Files/iCloud, change settings, import; verify previous settings and logs.
6. Recover previous local snapshot; check event log. Invalid backups must be rejected.
7. Offline: after first online load and service worker installation, close all tabs, reopen once online, enable airplane mode and reload. App should load and save locally. Updates take effect once old tabs are closed and the new worker activates.
8. Test portrait, landscape and optional Add to Home Screen; export before switching because storage may be separate.
 
No background execution while closed; clock catch-up only in v0.0.1. Flight event simulation comes later. Device clock changes affect simulation time. Browser storage can be evicted; external backups are essential. No login, sync, live API, or aircraft yet. 
 
Development: npm install; npm test; npm run build; npm run preview.

Hotfix: explicit clock formatting, startup diagnostics, and network-first navigation with offline fallback. Existing IndexedDB data remains unchanged.

## Airline selection v0.0.2a
Offline starter catalog: 51 airlines based on the official Infinite Flight 737-800, A380-800 and A320-200 fleet pages. Not a complete or live catalog. Each record includes a source page. Step 1 saves a draft only; difficulty, founding, homebase and the map are future builds. Existing saves gain an optional airlineDraft field without resetting settings. Test search by name, code, country, empty results, selection, continue, reload, change, backup/restore, offline. v0.0.1b accepted by user: 11/11 iPhone checks.

## Game configuration v0.0.2b
User accepted v0.0.2a with 13/13 iPhone checks. Complete four-step setup: airline, difficulty, customize eight planned rules, review and found. Drafts persist on Continue/Review. Founding assigns preset USD capital and reputation once. Sandbox balance null means unlimited. Profile fixed; recover previous snapshot to undo founding for tests. Homebase and map deferred. Rules are stored but simulation effects not active. Backups and previous selections compatible via additive schema-1 fields; do not downgrade founded saves to older builds.

Hotfix v0.0.2b.1: confirmed new game from founded airline page returns to selection; prior save is kept in bounded snapshot history, export for durable recovery. Clock/time-zone settings remain. Page/step changes scroll to top.

## World Map & Navigation v0.0.2c
After founding or reloading a founded airline, Map is the main screen. World Atlas 2.0.2 (Natural Earth 1:110m, public-domain source geography; ISC package), d3-geo and topojson-client are bundled at build time, no tile or API request at runtime. Drag, pinch, wheel, buttons and keyboard supported. Camera retained when switching pages during the session; reload resets world view. Mobile bottom navigation and desktop side navigation; More opens separate module pages. Unimplemented modules explicitly marked; zero aircraft, no airport markers or simulated flights. Existing save schema unchanged. Test actual production build, portrait/landscape, offline, camera retention, reset, nav, setup and backup.

## OpenStreetMap v0.0.2c.1
Online MapLibre GL JS 4.7.1 + OpenFreeMap dark style, OSM/OpenMapTiles attribution automatic. Contrasting runway/taxiway style layers where available. Zoom 0–20, 2D; test jump points EDDF, EDDM, MMMX. Online camera retained between pages. Manual offline switch, fallback on offline event, startup timeout, WebGL failure/context loss. Natural Earth bundled fallback with separate camera. No bulk tile downloads or persistent online tile caching. Detailed airport view requires internet. Raw OSM data, Overpass, offline airport layouts, taxi routing and aircraft overlays not implemented. Existing save format unchanged.

## Fullscreen map v0.0.2c.2
Map fills available viewport with floating status, side buttons and bottom dock. Management opens independent pages with back-to-map. Search has three test airports, not a worldwide database. Dark/light OpenFreeMap vector, explicit container height and readiness check using rendered source features; fallback to Leaflet standard OSM raster (online, no bulk downloads or service-worker tile cache, attribution shown) then bundled Natural Earth. During startup Natural Earth remains visible. Layer toggles affect separate runway/taxiway style layers only; other layers and satellite are future work. Map preferences and camera live in session memory, game saves unchanged. OSM tile service is best effort, for small prototype traffic only; comply with https://operations.osmfoundation.org/policies/tiles/ and replace provider if scaling. Actual iPhone rendering and deployment need testing.

## Persistent map v0.0.2c.3
User passed 15/15 practical checks for v0.0.2c.2; reported brief offline flash on navigation and style changes. The map now stays mounted at full viewport size behind management pages. Online replacement uses at most two map engines transiently; previous active engine remains visible while replacement loads, and movement is temporarily locked during switching. Failed replacement retains working previous map; actual online failure still uses raster/offline fallback. Test airport search explicitly commands mounted maps. Offline mode and initial cold start may still show Natural Earth. Save schema unchanged. Actual iPhone performance needs testing.

## v0.0.2d.1
User passed 7/7 practical map transition tests. From now on version titles use FlightOps + version only. The build downloads the public-domain OurAirports CSV and validates/compacts active large, medium and small land airports worldwide, preserving stable numeric ID, ident, ICAO/IATA/GPS/local codes, name, city, region, country, coordinates, elevation, scheduled-service flag and keywords. Closed airports, heliports, seaplane bases and other types are excluded. Build fails on download or incomplete dataset rather than publishing an empty catalog. Generated JSON is bundled as a lazy chunk and included in service worker precache; no runtime source requests, after successful installation offline search works. Search prioritizes exact codes, supports accent-insensitive name/city/country and filters by size and scheduled service. Results capped to 250 per query. Search jumps to any airport on existing map engine. No new map markers, runways database, timezone assignments or homebase yet. No save schema changes. Snapshot count/date determined at build, not preverified. OurAirports: https://ourairports.com/data/ (public domain, no warranty, not for navigation).

## v0.0.2d.1a
User accepted 14/14 checks in v0.0.2d.1; reported initial search hitch with ~47k airports. Catalog and index now preload once per session in a dedicated Web Worker; initial results cached before entering the game, subsequent queries debounced and asynchronous, pre-sort once and bounded rank buckets instead of sorting every query. Boot overlay waits for local save, airport catalog and initial map readiness (or offline fallback); new games initialize map after founding. Existing icon is temporary, final logo pending. New map tiles still load on demand; no bulk map downloads. Startup errors expose retry/reload, no save changes. Device test and production build pending. v0.0.2d.2 remains reserved for airport markers.

## v0.0.2d.1b
User accepted 9/9 startup and search tests in v0.0.2d.1a. Branding integration uses approved transparent logo, portrait splash, app icon and favicon. Upload the prepared `flightops-branding.json` file to the repository root; the build decodes the six local images into public/branding, generates the stylesheet and PWA manifest, updates favicon and Apple touch icon, and precaches assets with the existing service worker. Without the package the app deliberately uses the old icon and remains functional; no image files are currently committed by this change. The loading progress and readiness conditions are unchanged. Production and iPhone checks pending. Existing saves unchanged.

## v0.0.2d.1c
Use the exact original user-selected artwork (full wordmark and white background), resized to 192x192 WebP for lightweight local display. Asset is committed directly as public/flightops-logo.webp. Same image on initial HTML splash, React loading screen, management header and compact map airline button. No separate generated logo variants or branding-package upload needed; the build now ignores the earlier optional JSON branding pack. Existing PWA icon remains unchanged, and game logic, startup readiness checks and save schema are unchanged. Production and iPhone rendering still require verification.

## v0.0.2d.1d
Use the previously approved transparent full FlightOps emblem with wordmark (256px WebP, 7854 bytes) in the initial HTML splash, React splash, all management/setup headers and map airline pill. No separate brand text, white tile or old placeholder. Direct img references and new static CSS/asset filenames avoid old cached generated branding CSS. The generated branding prebuild is no longer needed. Favicon and manifest reference the same image; OS installation icon support is not tested. No save or simulation changes. GitHub asset hash verified; browser and production deployment checks remain pending.

## v0.0.2d.2
User accepted transparent branding. Airport markers query the existing preloaded worker after viewport changes, with zoom tiers, geographic bounds, priority, screen-space decluttering and a 120 marker cap per map. Vector and raster maps use native marker positioning; offline map uses equirectangular positions. Airport layer toggle, code labels at higher zoom, tap popup with basic airport data, zoom to airport, search selection. Airport records and saves unchanged; no homebase, timezone or runway database yet. Production build and device checks pending.

## v0.0.2d.2a
User passed 15/16 practical checks on v0.0.2d.2. Latest instruction: every visible marker carries a code, including world view; use fewer markers instead (up to 40 at z<3, 120 otherwise). During zoom-in and same-scale panning preserve previously displayed airports still in bounds before filling additional slots; zoom-out recalculates eligible markers. Existing markers may overlap rather than disappear in a changed grid. Worker and offline/online map support unchanged. IATA code preferred, then ICAO or dataset ident. No save changes. Production and iPhone check pending.

## v0.0.2d.3
User accepted 6/6 practical marker tests in v0.0.2d.2a. A primary homebase can be selected or changed in an airport details page, accessible from map popup (including search results) or Airline/More > Homebase. One optional canonical airport snapshot in the airline profile persists with existing IndexedDB and exports; old profiles default to no homebase. The homebase is highlighted in gold in all map engines, within visible bounds. Runways CSV joins by airport_ref/ID; dimensions, headings (true), surface, lighting and closed flags preserved. Geo-tz 8.1.11 build-time coordinate lookup assigns unambiguous IANA zones, device Intl formats the simulation clock and DST. Both generated datasets preload in the existing worker; no runtime network data fetch. Missing records/ambiguous zones explicitly unknown. One homebase only; no fleet relocation, secondary hubs, gate/taxiway geometry or costs yet. Build and device tests pending.

Verified 5/5 homebase/data logic tests using actual JS module code and fixtures, plus 14/14 marker logic tests. Fixed the online map homebase prop and linked Network to the homebase manager. Full npm build, data import and device tests are not yet verified.

## v0.0.2d.4
User accepted 16/16 practical homebase checks. Airport information > Airport infrastructure opens a separate north-up local SVG view with pan, zoom, fit, layer filters and object inspection. Explicit per-airport download via public Overpass API in a separate worker; 2/4/6 km radius by airport type, no bulk prefetch or startup requests, one request at a time and 10-second minimum interval, bounded response/geometry, no automatic retries. OSM node/way runway, taxiway, taxilane, apron, gate, parking_position, terminal and hangar objects, attributed ODbL. Not a verified airport boundary or certified inventory; nearby airports may be included, distant or relation-only objects omitted. Ground graph uses shared OSM node IDs, no inferred connections or pathfinding, runway edges flagged separately. Separate IndexedDB cache up to 12 airports, 30-day stale indicator, manual refresh, offline cached view, session fallback on storage error. Save schema unchanged. Eight fixture logic tests and five source integration checks passed; live Overpass/CORS, full build and iPhone checks pending.

## v0.0.2d.4a
User reported HTTP 502 at EDDM. Prefer Private.coffee Overpass, with one sequential fallback to overpass-api.de on 502/503/504 or network error, after 3.5 seconds; no retry on timeout, 429/406 or Retry-After. Cooldown after failures; 85s worker deadline. Replace around queries with bounded rectangles, split at antimeridian. Existing cache stays readable; no save or startup changes. Show provider/progress and preserve cache on failures. 14 fixture tests passed in JS harness, live endpoint/CORS/build and device verification pending. Provider terms: https://overpass.private.coffee/ ; OSM attribution retained.

## v0.0.2d.4b
Exact aeroway tag selectors, 60s server budget, 90s per-provider client deadline, 195s outer deadline; runtime timeout pauses rather than immediately retries. Automatic foreground queue checks the homebase after catalog initialization, downloads only missing infrastructure, deduplicates IDs, protects network airports from ordinary 12-airport cache eviction, exposes per-airport status and manual retry. Existing routes are not implemented yet; future route editor must call syncNetworkInfrastructure(homebase, routes) with originAirportId/destinationAirportId and enabled flags. Queue checks on online/visibility changes, no continuous background service, no startup blocking. Failed requests wait for explicit retry or a new session. Storage quota and provider availability remain limitations. Fixture tests only; production and live iPhone checks pending.

## v0.0.2d.4c
Repeated live Overpass timeouts reported. Pilot EDDM static infrastructure pack generated at GitHub build from Geofabrik Oberbayern PBF (https://download.geofabrik.de/europe/germany/bayern/oberbayern.html), clipped via osmium complete_ways and filtered to aeroway nodes/ways. Cache build output, retain actual OSM node IDs, ODbL attribution and source. Pack fetched only on demand (excluded from SW precache); existing IndexedDB and automatic homebase queue unchanged. EDDM does not fall back to Overpass if static pack is missing. Other airports still use live Overpass; static pack coverage must expand later. Build extraction step is nonfatal, so deployment can succeed even if EDDM data generation fails; check workflow logs. 3/3 JS fixture tests passed; actual extract/build/iPhone unverified. No new paid service.
