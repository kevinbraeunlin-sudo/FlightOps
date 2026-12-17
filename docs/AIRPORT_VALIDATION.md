# FlightOps airport validation standard

Status: playable baseline first (owner scope decision 2026-12-16). MMMX is the reference fixture, not a completed X-Plane airport. This is a simulator, not a real-world aviation clearance tool.

## Required baseline versus optional fidelity

Start with a small working subset (e.g. one aircraft model, several compatible stands and a runway), connect it to the existing POE engine and test an actual departure and arrival before expanding. Required: source identity, stand/taxiway compatibility codes, directed mapped connectivity, automatic pushback/taxi-in/taxi-out, native movement and protected footprints, runway/ATC coordination, real flight lifecycle and save/reload. Preserve all existing live protections and applicable airport restrictions. Missing stand/model combinations may be excluded explicitly rather than blocking the entire airport. Full catalog checks are useful coverage and must expand over time, but exhaustive geometry perfection is not a prerequisite for the first playable subset. Detailed gear, individual silhouettes, building/obstacle/height maps and survey-grade swept clearance are optional future fidelity work at all airports. Do not interpret absence of these optional data as surveyed clearance; do not make them a baseline gate.

## Start here (including new chats)

1. Read AGENTS.md, this document, docs/PROGRESSIVE_OPERATIONS.md, docs/SMART_TAXI_PLANNING.md and the relevant entries in DEVELOPMENT_BACKLOG.md.
2. Inspect the current main HEAD and its actual GitHub Actions job results. Do not rely on a previous chat or an old successful run. Record exact commit, source revision, airport ICAO and test environment.
3. Reuse the staged X-Plane adapter, shared aircraft catalog, taxi router, node editor, ground/tower authorities and simulation clock. Do not build a parallel production engine or duplicate settings. Keep the existing save, historical flight events and working production airport packages unchanged.
4. Work through the checklist below, record evidence, resolve blockers, rerun affected tests and regressions. Never fabricate a missing edge or widen a size limit to make a test green. Keep airport-specific corrections separate from source geometry, with provenance and source fingerprints.
5. The owner wants main-only development. Test before pushing where possible; report when a full local checkout is unavailable. Follow existing release policy in AGENTS.md. Airport readiness is independent of Pages deployment. Do not change workflow triggers or deployment policy implicitly.

## Stage 1 — source and identity

- Obtain a legally usable, pinned X-Plane apt.dat airport source (1130/1200 as supported), record provenance, license, checksum/revision and ICAO. Keep original source immutable. Load only relevant scheduled airports for normal gameplay; special test fixtures can remain.
- Parse runway ends, width, headings, elevation, directed taxi edges, source node IDs, A–F codes, hotzones, markings, ramp types, operations and airline metadata. Check malformed rows, duplicate IDs, disconnected components, missing size and runway metadata, source-to-native node bijection and stable stand identity. Duplicate display names must not alias separate stands.
- Inventory every stand (gate/tie_down/misc); do not equate every ramp position with a passenger gate. Validate airport ID and all feature references. Do not auto-connect stands by distance.
- Code: src/xplanePreview.js (parseAirport), src/xplaneInfrastructureAdapter.js (stageXpInfrastructure), src/xplaneMandatoryTaxi.js (xpSourceNodeIndex), src/xplaneTaxiNetworkAudit.js (auditXpAirportInventory, auditXpStandEvidence).
- Tests: test/xplanePreview.test.js, test/xplaneGroundTrial.test.js, test/xplaneInfrastructureAdapter.test.js.
- Pass evidence: source integrity, directed topology, documented duplicate/unknown data; no unreviewed stand connections. Unresolved data stays blocked.

## Stage 2 — size, aircraft and stand compatibility

- Audit the full current AIRCRAFT catalog, not just sample models. Use dimensions, A–F classification, source ramp aircraft type and explicit model/stand exceptions; distinguish missing data, incompatible, eligible and verified. Use all registered aircraft models, including regional, turboprop and non-airliner catalog types in diagnostic coverage. Do not imply all may operate at every airport.
- Record the full model × stand matrix; validate source/effective code, operation/stand type, model-specific restrictions, adjacent stand occupancy and parking pose. Confirm actual tug fit and aircraft dimensions for operational use. Supplemental dimension references and normalized contours are diagnostic only.
- Code: src/aircraft.js, src/standCodes.js, src/aircraftContourDiagnostics.js, src/xplaneCorrections.js, src/xplaneFleetContourAudit.js (xpDiagnosticStandCompatibility, auditXpCompatibleStandContours).
- Pass evidence: every combination explicitly classified; no generic widening of a model-specific permission; exclusions have reasons. Eligible does not mean usable.

## Stage 3 — taxi network, runway and holding points

- For each eligible model/stand and permitted runway end, test directed arrival and departure paths from appropriate access nodes. Test runway exits, high-speed exits where suitable, intersection departures, runway crossings and holding points against source/chart evidence. A runway connection node is not a verified hold-short point.
- Use the existing native computeTaxiRoute and movement calculation. Check direction, edge size, exact endpoints, no repeated nodes, no impossible turns, hotzone restrictions, blocked edges/nodes and no unrestricted fallback. Review approach to runway threshold, exit geometry, speed and wake compatibility.
- Code: src/taxiRouting.js, src/airportSurfacePolicy.js, src/smartTaxiCost.js, src/xplaneTaxiNetworkAudit.js (auditXpTaxiNetwork, auditXpAirportMotion, auditXpGroundMotion).
- Current motion audit covers diagnostic handoffs and selected models; full per-model/per-runway-end coverage is a remaining requirement. The historical 3,120 A320 cases are not a full airport clearance.

## Stage 4 — stand access and pushback

- Validate parking position and orientation, forward arrival lead-in, stop, pushback or verified self-taxi departure from each permitted stand. Arrival is independent, not reversed pushback. Use actual markings and network evidence; check heading/tangent continuity, acceleration/braking, tow coupling, release and forward continuation. Remote stand does not automatically imply a pushback or self-taxi permission.
- Run the bounded standard and extended searches; preserve successful first-pass candidates. Record unsuccessful search as unresolved, not proof of impossibility. Avoid unbounded search. Screen wide markings and exact source identities; do not assume all candidates are valid lead-ins.
- Check every compatible model with the relevant path and tug. Distinguish shared geometry stress tests, local stand access, full taxi route and controller execution. Do not combine them into a single pass statistic.
- Code: src/xplaneGroundTrial.js, src/xplanePushbackTrial.js, src/xplaneTaxiOutTrial.js, src/xplaneStandAccessTrial.js, src/xplaneFleetContourAudit.js (auditXpIndependentStandAccess).
- Pass evidence: physically supported and direction-specific gate/network connections, model-compatible path and verified departure/release procedure. Unresolved arrivals or departures remain non-operational.

## Stage 5 — existing protection (optional detailed contour/obstacle diagnostics)

- Owner decision 2026-12-16: prioritize the external aircraft outline (nose, fuselage, wings, tail, engines and propeller envelope where applicable) and the existing tug contour at sampled positions/headings. Preserve the existing conservative live 5 m collision protection; do not replace it with approximate outlines. Detailed wheelbase, track and individual landing gear coordinates are not required for the game's baseline. Estimated contact probes remain opt-in historical diagnostics only.
- Distinguish reference centerline off pavement, external tug envelope, lateral overhang, tail/fuselage/nose overhang, runway overlap and collision with supplied obstacle polygons. Overhang alone is not proof of collision; lack of obstacle data is not proof of clearance. Do not treat estimated wheel contacts as a readiness blocker. Existing path, size and runway checks remain mandatory.
- Preserve existing live footprint and occupancy protection, tug coupling, movement/path and runway checks. Optional later fidelity: improve external planforms or acquire licensed building/obstacle/height data if the owner requests it. No detailed obstacle mapping is required for baseline acceptance.
- Code: src/aircraftContourDiagnostics.js, src/aircraftFootprints.js, src/xplaneFleetContourAudit.js (auditXpContourPath, summarizeXpAccessFindings), src/xplaneObstacleDiagnostics.js.
- Current planforms are estimates; sampled polygon overlap is 2-D, not continuous swept or surveyed clearance. Record contour accuracy and obstacle coverage separately from flags. Optional contact estimates are not authoritative.

## Stage 6 — Preferred and Mandatory node routes

- Use the same node-to-node editor and underlying route representation (src/OperatingProfiles.tsx, src/AirportInfrastructurePage.tsx, src/programmedTaxi.js). First node = collector, last node = end; automatic legal connectors before/after. Preferred route can fall back if permitted; Mandatory must never be bypassed.
- Map each chart direction, exact runway end, aircraft model, stand or approved section to directed source node IDs. Do not infer the opposite direction by reversal or silently interpolate a chart-approved section. Record provenance, source fingerprints, verification and all applicable restrictions. Source changes invalidate stale records.
- Code: src/xplaneMandatoryTaxi.js (draftXpMandatorySourceSection, stagedMandatoryTaxi), src/taxiRouting.js (computeMandatoryTaxiSection). Drafts are not verified; actual XP editor/dispatcher integration remains open.
- Test exact stored segment order, edit/undo/delete, saved persistence, automatic connectors, correct runway/direction/model scope, blocked mandatory segment, wrong direction, source drift, unavailable collector and no prohibited alternative. Do not invent real chart crosswalks. Airport-specific exceptions must be exact and purpose-scoped.

## Stage 7 — native controller integration (not yet complete for MMMX XP)

- Reuse POE Apron/Ground/Tower/Approach/Departure/Center, not the legacy simulation as a fallback. Verify initial stand allocation, pushback/tug coupling and release, directed taxi movement, hold-short, line-up, takeoff, landing, exit, taxi-in and actual on-block events.
- Test parallel runway operations, wake/separation, exclusive runway occupancy when appropriate, crossing authorization for each runway, no conflict with landing or departures, no unsafe release on go-around. Validate runway exit braking and occupancy release from full protected footprint. Use high-speed exits where applicable.
- Test simultaneous pushbacks and taxi movements, opposing traffic, junction locks, queues, blocked exits, occupied stands, rerouting and recovery. No teleportation, duplicate allocations, fake OUT/OFF/ON/IN or silent fallback. Mandatory path blockage must cause hold/explicit failure, not bypass.
- Refer to docs/PROGRESSIVE_OPERATIONS.md and existing native regression tests. Integrate a tested subset of XP data with mapped, continuous local access and compatible routes first; use existing game protection rather than requiring detailed obstacle or silhouette data. Do not activate production simply because a network route exists.

## Stage 8 — automated day/endurance and acceptance

- Build deterministic airport scenario with actual mapped airport pack, mixed compatible aircraft, traffic in both runway operating directions, arrival/departure peaks, remote stands, heavy exceptions, scheduled traffic and ghost traffic. Start with low traffic, increase to 20 then 100 ghosts where suitable; run 24 simulated hours and repeat/checkpoint at 1x and accelerated speed (including 10x owner acceptance where supported). Do not require an airport to handle more traffic than its capacity; record demand and delays.
- Validate no collision, unauthorized runway entry, deadlock, endless holding, leaked reservations, stuck tug, lost flight or unexplained delay. Track counts, actual OOOI, runway utilization, queues, turnaround and recovery, performance, checkpoint/save/reload determinism and mobile rendering. Distinguish expected traffic delays from simulation errors.
- Existing scripts/verify-munich-endurance.mjs, scripts/verify-munich-day.mjs, scripts/verify-stuttgart-day.mjs, scripts/verify-ghost-map.mjs and scripts/verify-world-map.mjs are reference implementations using existing mapped packs. Adapt via shared entry points; do not claim they already run any XP airport. Existing manual workflows: .github/workflows/munich-endurance.yml, .github/workflows/full-regression.yml.
- Full generic XP controller/day harness and production acceptance are future work. A successful geometry test or CI run alone is insufficient.

## Run and record tests

Use Node 22 and installed dependencies in a complete checkout:
    npm install --no-audit --no-fund
    node --test test/xplanePreview.test.js test/xplaneGroundTrial.test.js test/xplaneInfrastructureAdapter.test.js
    npm test
    npm run build

Existing Pages workflow currently runs the three focused XP tests before build; AGENTS.md records an older no-automated-gates owner instruction. This procedure does not change either workflow or release policy; reconcile any change with owner explicitly. Manual full regression uses existing OSM fixtures and is not equivalent to full XP acceptance. MMMX preview and several projection/procedure helpers are currently airport-specific; generalize or configure them for a new ICAO, with regression on MMMX, before reusing them. Do not relabel MMMX-specific tests as generic by changing only ICAO.

For each airport record: ICAO, source revision/license/hash, code commit, model count, stand inventory, excluded/eligible combinations, each direction's candidate/missing/flag counts, exact failing model/stand/runway/end/edge, geometry evidence, chart and external contour/obstacle coverage, controller scenario and seed, runtime and test run link, owner acceptance, remaining blockers. Keep a versioned per-airport record (docs/airports/ICAO.md recommended) and concise DEVELOPMENT_BACKLOG.md entry. A future generalized runner should export JSON evidence and failure cases as artifacts, not just a successful test count.

## Failure handling and readiness gate

1. Reproduce the exact failure with fixed source and seed. Separate parser/import, source conflict, access, routing, geometry, controller and performance failures.
2. Make a deterministic general fix if supported; use narrow airport/model/direction-specific corrections only with evidence. Add regression for fixed and unaffected cases, negative/blocked variants and old saves where affected.
3. Rerun focused tests, inspect CI logs for exact commit; report cancellation, failures, skipped tests and unavailable local tools. Never adjust tests simply to hide a real defect.
4. Mark a supported baseline subset ready only after its intended stand/model/runway combinations have usable mapped routes, applicable mandatory restrictions and existing protection/controller checks pass, actual end-to-end operation, regression and save/reload are verified, and the owner accepts production migration. Run progressively larger traffic tests up to a representative 24h scenario before broader airport acceptance. Explicitly exclude unresolved cases. Optional detailed gear, silhouette and obstacle diagnostics are not readiness requirements. No silent production switch or data deletion.

## Current reference: MMMX (2026-12-16)

- 205 positions (100 gates, 105 non-gates), 75 catalog models, 15,375 total pairs, 5,188 eligible. 52 original diagnostic handoffs. 3,720 sampled network motions for A320/B767/A350 and four heavy D corridor samples passed; not complete model/runway coverage.
- Full compatibility/contour CI 49752290644: 29/29. Independent access CI 49754260792: 31/31. Extended-search CI 49755185516: 32/32 focused tests; deployment cancelled by newer push.
- Extended access: 2,766 unflagged / 1,727 flagged / 695 unresolved arrivals; 1,040 unflagged / 418 flagged / 1,219 unresolved remote forward departures; other 2,502 pushback and nine chart-procedure combinations. No operational stand access asserted.
- Owner chart: 747-8 at 26,33A,35A,41A,43,45,46A; A380 at 33A,35A; AN-124 at 41A,46A (not catalog integrated). Chart-controlled runway 05R/23L. Gate26 narrow B747-8 departure tow exception only, original E source retained. B7 crossing both runways needs controller permission; onward self-taxi not yet cleared. Gate35A curved reverse candidate, not operational. Exact applicable chart routes and native controller/day acceptance open; detailed external contour/obstacle improvements deferred.
- CI 49755563050: 34/35; synthetic wing-only test also included tail overhang at 12 m half-width; correct test surface to 15 m, verified isolated before commit. No production geometry relaxed.
- Next prioritize the actual native POE movement integration for a tested subset of ordinary aircraft and compatible stands. Use src/xplaneBaselineMovement.js to connect independent local stand access with native taxi routing in staging; controller integration and actual flight acceptance remain open. Expand supported stands/models, resolve applicable mandatory chart paths before enabling heavy models. Detailed gear, building and obstacle mapping deferred. Economics (fixed direction fares/capacity-aware demand) deferred until baseline flight operation.


## Second baseline airport: MMMY (2026-12-16)
Owner-selected destination for the first full A320-200 test flight MMMX→MMMY. Use `.github/workflows/mmmy-xplane-source.yml` to acquire the same pinned archive, preserve raw source and GPL notice, validate staged network and generate independent A320 arrival candidates/exclusions. Generic preview does not execute MMMX-specific diagnostics. Staged arrival path evidence is not runway release, reservation, ON or IN. Native Tower/arrival integration and end-to-end acceptance remain open; do not activate production or change existing saves.


## Generic route-triggered acquisition (owner decision, 2026-12-16)
The target is every supported scheduled-service route endpoint, rather than a bespoke workflow for every airport. Use the same licensed/versioned source archive, index ICAO once, and generate/cache small immutable per-airport source and staged packs with hashes and provenance. Request/prefetch both endpoints when the player creates a route; the existing airport activation worker loads validated packs when due, independently of camera. Show pending/unavailable states and retry; retain planned routes, do not invent operations or silently fall back. The static Pages client must never contain a GitHub PAT or write credential. Prefer a prepublished source index/packs where feasible; remote on-demand staging requires a trusted authenticated request service, deduplication by ICAO/source version, rate limits, and atomic publication to main or a versioned data store. Data extraction does not imply supported live movement. No automatic migration of existing saves.


## XA-TST B77W trial
Owner requested the first widebody exercise MMMX→MMMY using 777-300er. Run .github/workflows/b77w-xplane-test.yml; preserve Code E local and graph restrictions, report blocked admission and separate source candidates from actual OFF/ON/IN. Full flight acceptance remains open.


### Route-requested X-Plane source cache and MMMY inventory (2026-12-16)
Use the existing network queue and route preflight to request source only for network airports. The small same-origin X-Plane source index lists versioned published apt.dat files; verify exact Git blob identity, source ICAO, coordinates, and bounded size before keeping a separate IndexedDB source cache. The existing operational cache is never overwritten by staged data. A listed but staged airport is explicitly blocked for new route purchases until native operational acceptance; legacy-only airports retain existing explicit legacy preflight during migration. Missing source is reported as not published, not a successful X-Plane download. No client credentials, no remote extraction service yet. Current index contains MMMX/MMMY; generic prepublication or trusted on-demand extraction is still required for other airports. The MMMY audit inventories all 72 stands and source runway/edge/code facts, directed network topology across supported catalog dimensions, and actual native arrival/departure preflight for A320-200 and B77W gate subsets; remote stands and full live rotations remain open. No production admission from a preflight result.

## Owner update: operational airport catalogue (2026-12-17)

- Source inventory is developer-only discovery, not a player route catalogue. Prioritize all large and medium airports (scheduled first), with deterministic batches, source SHA and native audit version. Track unavailable and ambiguous sources, pending, partial, blocked and admitted records separately. Classify every aircraft type and stand, including incompatible models and missing native profiles; verify each supported stand/runway direction for independent arrival, taxi-in, pushback or verified self-taxi, taxi-out and native POE departure. Run real OOOI and checkpoint/save/reload scenarios and representative traffic. Record exclusions and failure reasons; never equate a local geometry pass with operating permission.
- Build one versioned admission registry keyed by canonical airport identity, source/package fingerprint and supported model/stand/runway combinations, consumed by map (online and offline), normal search, hub selection, route actions and runtime dispatch. Source-only and failed airports have no normal map pin or new route admission. Developer/test search retains the catalogue. Review existing production packages and saved hubs/routes before rollout; preserve existing saves and history, explicitly report blocked existing operations and do not silently substitute sources. Do not mark an airport ready until the applicable prior readiness evidence and owner acceptance are satisfied. Source changes and gate-size changes require affected-combination revalidation before admission is expanded.
- The physical stand map must expose effective A–F size, direct manual editing, and restore of downloaded/reference code through the same existing setStandCode action. Never merge passenger gate labels with unrelated physical stands or override independent runway, taxiway, footprint or aircraft-specific rules. Active operations remain locked; manual corrections are not automatically certified paths. Staged X-Plane stand editing and global world-map popup integration are separate pending work.

## Owner clarification: exhaustive aircraft × stand testing (2026-12-17)

- Before marking a whole airport fully tested, cover every current game aircraft model at every physical stand. Classify incompatible pairs using actual dimensions, size codes, stand type and applicable restrictions. For every eligible pair, use that aircraft's own native profile to exercise independent forward arrival/taxi-in and parking, pushback with the appropriate tug and verified release (or a verified self-taxi procedure), and taxi-out to permitted runway connections, including applicable runway/direction checks. Record actual simulated motion, failures and exact stand/model/runway identifiers, not just geometric eligibility. Missing native profiles, unknown compatibility, untested eligible pairs and unresolved movements remain open. No artificial widening or dummy profiles to obtain passes.
- Keep separate completion measures: catalogue pairs classified; eligible pairs with passing native arrival and departure movement; runway/direction coverage; actual controller flight OOOI and checkpoint/save/reload; representative mixed-traffic tests. A finished workflow can contain blocked cases and does not confer operational admission. The earlier small-subset baseline remains a developer milestone, not proof of complete airport coverage. Full airport acceptance requires all applicable cases resolved and the production package/registry enforcement and owner acceptance; any narrower player release would require an explicit owner scope decision. Preserve existing saves and committed operations.
- Dependency: complete the aircraft catalogue and native movement profiles in the owner's separate aircraft workstream, then rerun the airport matrix against the updated model/audit versions. Current server diagnostics classify the full catalogue, but full native arrival/departure preflight is limited to A320-200 and B777-300ER, and full flights are isolated tests. No production admission from these reports.

- Stand procedure overrides: direct selected physical stand control for automatic, pushback required and no-pushback forward roll-out. Reuse existing saveStandDeparture preference; no permission to reverse an arrival path or invent a forward exit. Existing mapped legacy stands support the control; staged XP identity/procedure storage and audit invalidation remain pending. A forward rollout requires a valid outward-facing pose or verified drive-through geometry.

- 48-hour in-game acceptance: isolated accelerated native scenario for every new airport; report actual OOOI, failed/blocked phases by aircraft/stand, source identity, replay and traffic coverage. Show a compact screenshot-friendly issue list and full export, classify developer/profile vs airport correction issues without implying a size override repairs geometry. First implementation supports only the proven MMMX/MMMY fixed-fixture single B77W scenario; every other airport explicitly unsupported, not passed. Generalize native staging and traffic scenarios before automated admission; automatic route-opening 48h test and persistence/invalidation still pending.
