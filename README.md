# FlightOps v0.0.1b — Local First
Mobile-first React web app. No server, no cloud database, no Replit. All gameplay settings, clock and event logs stay in IndexedDB on the device. Five prior snapshots are retained. External JSON backup includes the full current save. Schema version 1; future schema migrations are not implemented yet.
 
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
