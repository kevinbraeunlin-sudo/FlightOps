# FlightOps: simple by default

Owner direction, 2026-12-14: rebuild the product around one obvious place for each decision. Keep live simulation fidelity internally; the UI is not a debug console.

## References
- The Airline Simulator (https://apps.apple.com/de/app/the-airline-simulator/id6741754157): route/demand/fleet as the core loop.
- Airline Empire (https://apps.apple.com/de/app/airline-empire-flight-tycoon/id6806410538): compact fleet/route loop and game-time control.
- Airline Manager (https://apps.apple.com/de/app/airline-manager-2027/id1487669805): live map and fleet growth.
- Airlines Manager (https://www.paradoxinteractive.com/games/airlines-manager/about): capacity, fares and route profitability.
These are feature references, not claims of hands-on playtesting or designs to copy.

## Product ownership
| Area | Owns |
|---|---|
| Map | Live positions, search, follow, situational awareness |
| Routes | Origin/destination, frequency/schedule, allowed aircraft types, flight-specific fares and optional preferences |
| Fleet | Purchase, registration, cabin, livery, taxi speed, aircraft-type turnaround |
| Flights | Today's operational status, actual timings, issues; no duplicate editing |
| Airports | Shared stand compatibility, runway/exit/taxi profiles |
| Finance | Actual results and forecasts with explicit distinction |
| Settings | Clock/preferences, save/restore |
| Developer | Diagnostics, labs, manual tests |

Core loop: buy aircraft → choose route → see demand → choose type → set schedule → save → watch flight. Defaults handle gate compatibility, BTV, ground, dispatch, and flight performance. Detailed overrides are optional and have one canonical editor. Existing settings remain readable and recoverable until their single owner is migrated. No airline reset, no new save format, no alternate engine or new branch.

## Incremental reconstruction
1. v139 route list, demand presentation, three-step new flight wizard and compact aircraft picker; remove duplicated More shortcuts/planned placeholders. Keep existing edit forms and underlying saved actions initially. No simulation changes.
2. Unify new/edit schedule surfaces and pricing into the same route workspace; remove duplicate planning and settings controls only after parity audit. Simplify flight and fleet details; canonical aircraft-type servicing editor.
3. Consolidate airport settings, then clock/finance/settings and onboarding. Verify legacy references and remove obsolete UI only when equivalent capabilities remain.
4. Simplify underlying state ownership and automatic default calculation without introducing duplicate planners or resetting saves.
5. Ground issue from v138: reserve verified swept pushback corridor before movement; other traffic must stop outside or find verified alternative. Preserve full footprints and stopping envelopes. Requires separate simulation change and replay checks.

Manual test acceptance: small iPhone screen, create route and flight from a map and from Routes, paired and single flight, existing aircraft types and unsuitable range, schedule and fare locks, existing saves, old routes, optional gates, no duplicate editing. No claim this is complete until owner tests. Manual regressions remain available, build-only Pages as requested.

## Stage 2 implemented in v140
v140 second simplification stage. Canonical Schedule navigation now resolves to Routes (old shortcuts remain functional); route detail owns flight schedule and ticket prices, with one flight selector and live per-schedule passenger/profit forecast. Existing setDirectionFares schedule scope and booking locks unchanged; no implicit bulk fare changes. Compact rotation cards and one shared create/edit wizard replace two large edit layouts; edit opens at schedule step, previous step changes permitted aircraft types, non-linked edits can change airports. Preserve explicit saved return time when editing outbound; linked rotation deletion and continuation actions retained in detail. Exact fare input collapsible, extra forecast metrics under details. No simulation, schema, BTV or airport data changes. v139 Pages successful; navigation alias checks and structural audit before push, no full local browser suite; manual regression only by owner request. Remaining UI/settings duplication, ground reservation and overnight IN regression open.

## Stage 3 implemented in v141
v141 Fleet reconstruction stage 3. Single compact registration list and unified aircraft details for both legacy and POE, Overview/Flights/Settings; reuse actual fleetRows and existing actions. Cabin/livery remain locked during active POE, taxi speed editable as before. Shared turnaround now under Fleet / Aircraft types only; old Ground operations links resolve to that workspace, removed duplicate More entry and per-tail editor. Turnaround input scales existing task start/end boundaries, validates all dependencies and duration limits, saves only existing groundProfiles via saveGroundProfile; optional task timings edit same draft; no new persisted setting. Type profiles viewable but not editable during active POE. Purchase returns to Fleet; technical weight reference collapsed. No engine, save schema, BTV or airport changes. v140 Pages completed successfully. Focused turnaround/alias checks performed with representative Airbus/Boeing types; browser/full regression not run per owner policy. Pushback and overnight IN issues remain open.

## Stage 4 implemented in v142
v142 airport consolidation (stage 4). Network tab presented as Airports, one compact deduplicated inventory (homebase, active/disabled schedules, opened routes, owned aircraft stored location; inventory only, dispatcher activeNetwork unchanged). Airport overview simplified, airport settings single shared map with Map/Gates/Runways & taxi and Gates subviews for compatibility, preferences/groups, stand sizes. Existing shared taxi/runway editors retain scope selector for saved flights; removed duplicate embedded taxi editor from flight form, and direct network taxi buttons. Legacy operational taxi shortcut opens the same AirportDetailsPage seeded to direction; old Taxi planner navigation resolves to Network. Flight-specific preferred gates remain in route editor (not same as shared stand compatibility). Map inspection stand-size and departure links use existing canonical controls, no new persisted fields. Keep quick preferred-stand toggle in map and preference list for removal; remaining legacy files intentionally retained pending cleanup. Data diagnostics collapsed; package downloading/retry preserved. POE lock applied to shared airport edit actions while permitting viewing and downloads. No changes to engine, BTV, stored preferences or saves. v141 Pages completed successfully. Isolated navigation/inventory checks, full browser regression not run per owner policy; pushback and overnight IN issues still open.

## Stage 5 implemented in v143
v143 stage 5: Finance is the sole founded-airline operating results page (legacy Overview routes to Finance; setup Overview remains). Cash and actual period results first; capital, ledger details and diagnostics progressively disclosed. No forecast values are treated as settled cash. Airline profile no longer repeats finances, fleet count or servicing editor; default operations model remains here. General Settings retains time zone, save/export/restore, shared airport library, engine selection and reset safeguards. Developer now owns recorder and performance diagnostics; duplicate developer pause button removed. Existing controls, action payloads, engine, persistence and save schema unchanged; no automatic test gate added. v142 corrective Pages run 49384230118 succeeded. v143 build and owner/browser acceptance pending; pushback and overnight IN issues remain open.

## Stage 6 UI cleanup implemented in v144
v144 cleanup stage 6 (UI/navigation scope): removed retired DispatcherPage.tsx and RouteGroundSetup.tsx after reviewing TSX consumers and relevant regression sources; current Flights and airport workspace retained. Removed obsolete module previews and unused menu exports; More now renders the same canonical navigation groups used for page admission. Developer remains accessible from Settings. Retired, unimplemented module destinations resolve to More, existing aliases preserved. Removed unused AirlineSetup callback and Schedule imports. No engine/controller, save format, airport data, or test-gate changes. Existing regression scripts retained; static audit was not a full repository-wide dependency analysis or browser run. v143 Pages 49384928792 succeeded; v144 build and owner acceptance pending. Legacy/POE coexistence, pushback and overnight IN remain open; engine cleanup requires independent parity and migration evidence.

## Stage 7A implemented in v145
v145 stage 7A: central read-only operations authority selects none, legacy, POE setup or active POE from the existing saved state. Shared checkpoint/cursor, sync eligibility, forecast eligibility and forecast interruption rules used by the app and simulation action boundary. Preserve parked legacy setup presentation without permitting legacy sync or forecast during POE setup. Skip legacy assignment calculations and stale forecast results when POE selected; memoize preparation fallback at display-second granularity, preserve scheduling cadence, revision lease, worker priority and existing engine transitions. Header balance links directly to Finance. No new persisted state, no migration, no physics or separation changes. Focused authority tests added, not run; build and full owner/browser regression pending. v144 Pages 49385482121 succeeded. Stage 7 remains in progress: controller/planner convergence, migration parity, pushback reservation, overnight IN and measured performance not yet verified.
