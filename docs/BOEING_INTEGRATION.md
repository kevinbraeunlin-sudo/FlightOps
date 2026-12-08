# Boeing catalogue and local image import

Scope: 19 commercial Boeing models (737-300 through -900, MAX 8, 747-200/-400/-8, 757-200, 777-200ER/-200LR/-300ER/F, 787-8/-9/-10); no 737-100/-200 per owner's current icon package. Military reference stays unchanged. Existing aircraft IDs and saved livery IDs preserved. 777F shares the B77L map silhouette with the 777-200LR, but uses B77F as its distinct internal livery directory. It is not a new ICAO designation.

19 models share 18 Boeing icon keys. With 14 existing Airbus keys, total is 32. The supplied 737 archive contains seven 1137×1383 RGBA PNGs directly at ZIP root, 573607–623939 bytes uncompressed. The importer previously rejected root paths and its 500000-byte ceiling was too low. Accept recognized root ICAO filenames and nested canonical paths, 2 MiB per aircraft icon; keep strict allowlist, PNG signature, size and image-dimension checks, existing 35 MiB ZIP cap, existing livery cap. Existing IndexedDB keys preserved. No binary images added to GitHub: owner imports on device. No invented silhouettes for other aircraft.

Liveries: partial public IF index, plus existing Boeing legacy livery references linked to stable image paths. Historic -300/-400/-500/-600 have a generic game option only until user supplies a verified livery list. Do not mark missing liveries as unavailable in IF. ZIP paths images/<asset key>/<slug>.png or <asset key>/<slug>.png. Unknown files are not treated as verified liveries. The user's next actual livery ZIP can extend the index. Sources: individual https://infiniteflight.com/fleet pages, and representative real dimensions from https://www.boeing.com/commercial/airports/plan-manuals and https://modernairliners.com/boeing-737/. Additional geometry references in source.

Performance: IF range/Mach/ceiling for available models where known; 747-200 uses provisional normal cruise Mach .85 rather than confusing MMO with cruise. Historical four cabin/range limits and new prices are game reference estimates, not measured IF values. All ground speed/acceleration and flight motion are provisional game calibration. NG baseline span without winglets matches current icon reference; 757 baseline non-winglet span. Winglet variants and IF measured empty/fuel/cargo/ZFW/MLW/MTOW remain open, do not invent or label operational weight readiness. Existing Weight & Balance stays unavailable for incomplete types. No Ground/Runway algorithm changes in this branch.

Verification: 23/23 focused source-harness checks passed (catalogue, every Boeing geometry, scaled icon, cabin, taxi calibration, livery ID/path compatibility, actual seven archive names/size limit and gate codes). Full flight/ground integration, browser storage and npm CI not yet verified. Pure ZIP parser now separately exposed to Node tests. Added a PR-only npm test/build workflow; Pages deployment remains main-only. Target release display version v0.0.6c.11b. No publication claim until Pages succeeds.

- Additional focused validation: smooth taxi plans and cruise predictions passed for all 19 Boeing models; the supplied seven-image ZIP decoded byte-for-byte identically in Node 22. Browser IndexedDB import still requires on-device acceptance.
- First PR run: 523/525 tests passed; the two legacy count assertions were updated to verify the four explicitly historical capacity references and the unchanged 439 Airbus preview paths separately from the expanded 688-path index.

## Extension to 36 variants
The original 19 models, prices, baseline non-winglet geometry and livery paths stay unchanged. Added 17 game-reference variants including all six 767 models, 737-100/-200, MAX 7/9/10, 747-100/-300/SP, 757-300, 777-200/-300. 31 unique Boeing ICAO icons, 45 with Airbus. All additional liveries Generic until indexed; measured IF weights remain pending. B77F remains the existing internal freighter livery key. Shared ICAO keys use separate livery asset directories where necessary; they are not ICAO designators. 707/717/727 and 777X remain outside scope. 

| Model ID | Map icon filename | Livery asset folder |
|---|---|---|
| 737-100 | B731.png | images/B731/ |
| 737-200 | B732.png | images/B732/ |
| 737-300 | B733.png | images/B733/ |
| 737-400 | B734.png | images/B734/ |
| 737-500 | B735.png | images/B735/ |
| 737-600 | B736.png | images/B736/ |
| 737-700 | B737.png | images/B737/ |
| 737-800 | B738.png | images/B738/ |
| 737-900 | B739.png | images/B739/ |
| 737-max-7 | B37M.png | images/B37M/ |
| 737-max-8 | B38M.png | images/B38M/ |
| 737-max-9 | B39M.png | images/B39M/ |
| 737-max-10 | B3XM.png | images/B3XM/ |
| 747-100 | B741.png | images/B741/ |
| 747-200 | B742.png | images/B742/ |
| 747-300 | B743.png | images/B743/ |
| 747-400 | B744.png | images/B744/ |
| 747-8 | B748.png | images/B748/ |
| 747sp | B74S.png | images/B74S/ |
| 757-200 | B752.png | images/B752/ |
| 757-300 | B753.png | images/B753/ |
| 767-200 | B762.png | images/B762/ |
| 767-200er | B762.png | images/B762ER/ |
| 767-300 | B763.png | images/B763/ |
| 767-300er | B763.png | images/B763ER/ |
| 767-300f | B763.png | images/B763F/ |
| 767-400er | B764.png | images/B764/ |
| 777-200 | B772.png | images/B772-200/ |
| 777-200er | B772.png | images/B772/ |
| 777-200lr | B77L.png | images/B77L/ |
| 777-300 | B773.png | images/B773/ |
| 777-300er | B77W.png | images/B77W/ |
| 777f | B77L.png | images/B77F/ |
| 787-8 | B788.png | images/B788/ |
| 787-9 | B789.png | images/B789/ |
| 787-10 | B78X.png | images/B78X/ |

Reconciled source-harness validation: all 36 Boeing models passed geometry/icon scale/cabin/taxi/flight profile/gate/unknown-weight checks; counts 72 models, 45 map icons, 705 livery paths; all seven owner ZIP names and six 767 livery directories resolved; previous B77F key retained. Full combined CI and phone import acceptance pending.

## Owner screenshot package — v0.0.6c.13
All 428 supplied PNG paths are indexed, including 4 Classic/600 Generic copies, 777F under B77F, and distinct historical/special designs. Each file is 480 × 190 pixels. The ZIP is imported locally (not checked into the repository). Total accepted preview paths: 884 (439 Airbus, 428 supplied Boeing, 17 additional Generic references without owner images). Missing reference-only models including 767 still have no supplied preview. Map icons remain 31 Boeing + 14 Airbus, use separate icon ZIP importer; 777F shares B77L silhouette. Existing 737-800 and 787-9 legacy IDs remain unchanged. New operator codes are restricted to established FlightOps airline mappings; other unassigned affiliations remain unverified. No new selectable airlines are added. Full CI and device acceptance pending.
