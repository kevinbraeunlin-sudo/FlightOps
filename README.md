# FlightOps v0.0.1 — Technical Foundation

Mobile-first browser game foundation. No Replit or local bridge. This release intentionally does not implement aircraft, schedules or flight tracking yet.

## Deployment (Cloudflare Workers)
1. Open Cloudflare dashboard > Workers & Pages > Create application > Import a Git repository.
2. Connect GitHub, select the private FlightOps repository and branch main.
3. Worker name must be flightops. Set build command to `npm test && npm run build` and deploy command to `npx wrangler deploy`. Root directory is repository root.
4. The Wrangler configuration requests automatic provisioning of a D1 database named flightops-db. If provisioning fails, create a D1 database in the dashboard and set its database_id in the configuration.
5. Open the actual workers.dev URL from the deployment dashboard. Future commits can automatically trigger builds.

## Acceptance checks
- Open Overview on iPhone, verify backend and database online, UTC clock and local airport time.
- Settings: change airline name and timezone; reload page and verify settings remain.
- Developer: enable test mode; clock pauses. Advance one hour/day; resume and pause; return to real time.
- Settings: download backup, change settings, restore backup, verify clock/settings.
- Developer: inspect event log.
- Close and reopen browser; confirm server state persists for the same browser session.
- Check portrait and landscape, including safe area.

## Notes
State lives in D1, isolated by an opaque browser session cookie; there is no account login or cross-device sync yet. A private GitHub repo does not make the deployed URL private. Do not enter sensitive personal information; access controls and session lifecycle management are required before public launch. Backups contain clock and settings, not event log. Developer clock changes do not affect real-time mode. No offline operation. No periodic simulation events yet, only a server-anchored clock. 

Local development: npm install; npm test; npm run dev. The deployment build runs the tests before uploading. The next release is airline and airport data.
