# FlightOps — Development Backlog

Last reviewed: 2026-12-02 · v0.0.4 (implementation; owner acceptance pending)
Owner-approved practical acceptance: v0.0.2e, all 15 checklist items passed.
This is the persistent register of deferred requirements, technical debt and outstanding verification. It supplements the version roadmap; passing a release's acceptance checklist does not close unrelated open items.

## Review protocol

- Read this file before starting each new version and whenever the owner asks for open development points.
- Review items whose target milestone is approaching. Ask for a decision only where necessary; do not silently discard or indefinitely postpone a dependency.
- Append new deferred work with a stable ID, originating version, target milestone, and acceptance criteria. Record status changes and evidence; retain completed entries in a closed section.
- Distinguish implemented, locally tested, CI-verified, and owner-accepted behavior. Do not equate published data packages with complete infrastructure.
- Update this file at the end of each implementation/release review. No version bump is required for backlog-only edits.

Status: OPEN = not implemented or incomplete; VERIFY = implementation exists but verification remains outstanding; DEFERRED = deliberately reserved for a later milestone. Target milestones are planning guidance, not promises.

## A. Aircraft, liveries and airline catalog

| ID | Status | Origin | Target | Requirement and acceptance criteria |
|---|---|---|---|---|
| AC-01 | OPEN | 0.0.2e | Before expanding fleet market | Reconcile the 51-model snapshot with the complete supported Infinite Flight fleet; verify each variant, stable local ID and ICAO designator. Distinguish actual IF variants from candidates and historical models. |
| AC-02 | OPEN | 0.0.2e | Before fleet market expansion / IF integration | Complete and verify per-model livery lists and airline mappings, including special/old liveries, cargo operators and carriers absent from the starter airline catalog. Missing match must not be interpreted as unavailable. Baseline: 105 indexed entries across five models. |
| AC-03 | OPEN | 0.0.2e | 0.0.3 and before performance-dependent modules | Complete verified dimensions, MTOW/MLW, fuel, payload/cargo, seating, range, cruise and ceiling; use explicit unknowns rather than invented reference values. Distinguish maximum seating from configured cabin. Verify models before making them operationally eligible. |
| AC-04 | OPEN | 0.0.2e | 0.0.3 / 0.0.9 | Review provisional purchase prices, used vs new aircraft, leasing, operating costs and difficulty balance. Game values must be clearly separated from actual aircraft prices. |
| AC-05 | DEFERRED | 0.0.2e | 0.0.15 | Verify SimBrief aircraft types and profiles per variant; weights, cabin/cargo configuration and OFP integration. Candidate ICAO codes are not validated profiles. |
| AC-06 | DEFERRED | 0.0.2e | 0.0.16 | Verify official IF aircraft/livery identifiers and supported integration/authentication, API permissions and limits. Local identifiers are not IF UUIDs. No credentials in public code. |

## B. Airport infrastructure — parallel data workstream

| ID | Status | Origin | Target | Requirement and acceptance criteria |
|---|---|---|---|---|
| AP-01 | OPEN | 0.0.2d.4f / 0.0.2e | Parallel, review each release | Expand static packs to every active land airport in the OurAirports catalog (~47,000 at current snapshot), prioritizing scheduled service and network airports. Include small fields and numeric OurAirports IDs. Latest index checked during v0.0.3: 49 package entries published; actual regional downloads/coverage still need verification. Audit against the actual catalog. |
| AP-02 | VERIFY | 0.0.2e | Next release review | Verify regional Actions end-to-end: actual source download, filtering, validation, branch publication, coverage audit, download of a newly published regional pack on iPhone, daily schedule and cooldown. Inspect failures instead of claiming publication on configuration alone. |
| AP-03 | OPEN | 0.0.2e | Parallel, before worldwide coverage claim | Resolve boundary-crossing airports, antimeridian, oversized extracts, uncovered regions and repeated failed regions. Explicitly track missing/partial/empty source data. Avoid false completeness claims or fabricated geometry. |
| AP-04 | OPEN | 0.0.2e | Before automatic publication budget reached | Review 600 MiB current-pack budget, Git repository history, index size, GitHub bandwidth/storage, hosting and batching. Preserve zero-cost architecture where feasible; obtain approval before paid services. Avoid repeatedly downloading huge regions for each airport where practical. |
| AP-05 | OPEN | 0.0.2d.4 | Before 0.0.13 | Improve airport membership/extent beyond approximate 2/4/6 km bounding rectangles; account for nearby airports, distant facilities, relation-only geometry and incomplete data. Document provenance and ODbL attribution. |
| AP-06 | VERIFY | 0.0.2d.4e | Next release review | Confirm IndexedDB persistence after a complete app reload: reopen EDDM infrastructure in airplane mode, verify local storage source without another download. Offline use within a session previously passed; reload persistence was not specifically checked. Do not change intended return-to-map behavior. |
| AP-07 | VERIFY | 0.0.2d.4b / 0.0.2e | 0.0.4 | Implemented persisted route origin/destination IDs and enabled state in syncNetworkInfrastructure(homebase,routes); verify actual device download. Deduplicate, queue missing packs, protect active network airports, reuse cache; handle publication pending and quota errors without blocking the game. Homebase automation is already implemented. |
| AP-08 | OPEN | 0.0.2e | Before 0.0.13 | Distinguish published packages from operationally usable geometry: validate runway/taxiway graph coverage, missing gate/stand connections, multiple components, stale snapshots and changes. Establish refresh/version policy and manual recovery; preserve correct OSM node topology. |
| AP-09 | DEFERRED | 0.0.2d.4 | 0.0.13 | Actual ground routing/pathfinding, runway entry/exit handling, taxi direction/constraints, stand assignment, aircraft size compatibility, ground movement, occupancy and conflicts. Gates are not interchangeable with stands; no invented links. |
| AP-10 | DEFERRED | 0.0.2d.3 | Network / fleet expansion | Additional hubs and operating bases, costs, fleet/crew positioning when a base changes. Current homebase is a single saved reference, not relocation. |

## C. Platform, UX, reliability

| ID | Status | Origin | Target | Requirement and acceptance criteria |
|---|---|---|---|---|
| PL-01 | VERIFY | 0.0.2d.1d | Release polish | Confirm installed iOS PWA home-screen icon and favicon; transparent logo accepted in app and splash. |
| PL-02 | DEFERRED | 0.0.2c | Map expansion | Satellite and further map layers (weather, day/night, gates, aircraft, routes). Verify source terms, attribution and offline behavior. |
| PL-03 | OPEN | 0.0.2c.2 / 0.0.2e | Before wider public release | Review public OSM tile/provider limits and scalable compliant alternatives. No unauthorized tile prefetch or bulk tile caching. |
| PL-04 | OPEN | 0.0.1 onward | Ongoing / before 0.1.0 | Verify save migrations, backup/export/import, interrupted writes, storage eviction and quota handling as state grows. Local-first, no cloud sync currently. Test regression on iPhone and offline after significant changes. |
| PL-05 | DEFERRED | 0.0.1 | 0.0.6 | Real-time simulation catch-up from saved state after app was closed. Browser/PWA cannot guarantee continuous background execution; do not simulate by relying on timers while closed. |

## D. Integration checkpoints on the main roadmap

These are not new features to implement out of sequence. Check the dependencies at the indicated versions.

| Milestone | Deferred dependencies and acceptance |
|---|---|
| 0.0.3 Fleet | Implemented purchase-only foundation; validate canonical purchase price, registrations, livery, balance and delivery airport; owner device/CI verification pending. Leasing, resale and delivery lead times remain open. No aircraft dispatch readiness implied. |
| 0.0.4 Schedule | Implemented recurring directional flights, local departure weekdays, type allow-list, estimated/custom block time, UTC/DST preview, active route map and network status; practical verification pending. |
| 0.0.5 Dispatcher | Compatible aircraft availability/location, turnaround, inbound arrival, look-ahead rotation, no teleportation. |
| 0.0.6 Real time | Event-based flight lifecycle, time acceleration and catch-up, reproducible state, PL-05. |
| 0.0.7 Map | Live simulated aircraft and flight status overlays, independent of actual IF server traffic. |
| 0.0.8 Demand | Public route-statistics inputs when available, seasonal/daily variation, booking curves, competition and spillover. |
| 0.0.9 Economy | Pricing, operating costs, reputation/service, balance and accounting; AC-04. |
| 0.0.10 Capacity | Automatic and manual compatible aircraft swaps, passenger/cargo/cabin constraints, downstream rotation checks. |
| 0.0.11–0.0.12 Crew | Recruiting, independent crew pool, FTL/rest/positioning, reserve crews, joint aircraft-and-crew rotation timeline. |
| 0.0.13 Ground | AP-05, AP-08, AP-09; real geographical ground movement with reliable missing-data fallback. |
| 0.0.14 Maintenance/OCC | Maintenance, disruptions and operational control. |
| 0.0.15 SimBrief | AC-05. |
| 0.0.16 Infinite Flight | AC-06; player flight reservations, OUT/OFF/ON/IN distinctions, compliant API usage and policy review before persisting IF-derived metrics. |
| 0.0.17 Rewards | Punctuality/reward rules subject to integration permissions. |
| 0.1.0 Integrated alpha | Full backlog audit, resolve blockers and explicitly decide remaining deferrals, regression and device tests. |

## Closed / superseded notes

- Accepted: v0.0.3b 10/10 practical checklist, according to owner.
- Accepted: v0.0.3 16/16 practical checklist, according to owner.
- Accepted: v0.0.2e 15/15 practical checklist, according to owner.
- Accepted: v0.0.2d.4f 8/8 practical checklist, with worldwide publication explicitly not complete.
- Accepted: v0.0.2d.3 16/16 homebase and airport information checks; v0.0.2d.2a 6/6 marker correction checks.
- Live Overpass download attempts were superseded by static data packs after repeated failures. Do not restore them as a default solution without new evidence.
- Original transparent FlightOps logo accepted; earlier white-background and placeholder iterations superseded.


## v0.0.3 follow-up items

| ID | Status | Origin | Target | Requirement and acceptance criteria |
|---|---|---|---|---|
| FL-01 | OPEN | 0.0.3 | Fleet expansion / 0.0.9 | Leasing, used-aircraft market, resale, recurring costs, delivery lead times; expand the purchase-only balance invariant to transaction accounting. |
| FL-02 | OPEN | 0.0.3 | Before dispatcher / crew modules | Verify full operational aircraft data (AC-03), actual cabin and cargo configuration, aircraft condition, crew recruiting/assignment and compatible airport operation. Provisional ownership does not imply dispatch readiness. |
| FL-03 | VERIFY | 0.0.3 | Next release review | Verify purchase, duplicate prevention, cross-tab revision protection, sandbox, livery edits, offline reload and backup on iPhone; 500-aircraft prototype cap and immutable parked locations pending later simulation. Registration validation is in-game only, not a real-world registry lookup. |
| FL-04 | OPEN | 0.0.3 | Fleet expansion | Stable livery identities across future catalog refreshes (currently indexed IDs); migration policy for corrected/retired models and liveries. Support airline/country-specific registration formats and optional automatic suggestions. |

## v0.0.3a cabin follow-up

| ID | Status | Origin | Target | Requirement and acceptance criteria |
|---|---|---|---|---|
| CB-01 | OPEN | 0.0.3a | Before operational capacity/demand | Replace approximate economy-equivalent space budgets with verified model/variant cabin limits and layout constraints; validate physical seat rows, aisles, exits, pitch/width, galleys, lavatories and deck allocations. All current passenger market caps now match official public Infinite Flight fleet-page passenger counts; actual in-sim loading verification and physical seat footprints/LOPA remain open. |
| CB-02 | OPEN | 0.0.3a | 0.0.8–0.0.12 | Connect saved class capacities and comfort to demand, class fares, service/reputation, crew staffing, aircraft swaps and payload; support cargo configuration. |
| CB-03 | OPEN | 0.0.3a | 0.0.9 / maintenance | Add seat installation/refit costs, downtime and restrictions. Currently free immediate parked-aircraft refit. |
| CB-04 | VERIFY | 0.0.3a | Next release review | Verify new sliders, automatic economy refill, full-IF all-economy limits, rounding, saved version-2 cabins and legacy migration, freighters and backups on device. |

- v0.0.3b: User confirmed cabin editor present in 0.0.3a, requested sliders and automatic Economy fill; not a full acceptance of all 0.0.3a tests. Passenger limits sourced for all 37 currently purchasable passenger types; other aircraft catalog completeness remains AC-01. Actual Infinite Flight loading-screen maxima still require in-app cross-check if discrepancies reported. Legacy cabin migration replaces economy comfort with standard, preserves upgraded seats where feasible and trims only if needed; no financial changes.

## v0.0.4 schedule follow-up

| ID | Status | Origin | Target | Requirement and acceptance criteria |
|---|---|---|---|---|
| SC-01 | OPEN | 0.0.4 | 0.0.5–0.0.6 | Materialize dated flight instances with stable identities, effective dates, cancellation and edit semantics, and operational rotation assignment; no existing instances yet. No aircraft or crew assignment on schedule creation. |
| SC-02 | OPEN | 0.0.4 | 0.0.5 / 0.0.15 | Replace rough great-circle block estimates with route/weather/aircraft performance and actual learned gate-to-gate times; check runway/range/payload compatibility. Current warnings not dispatch approval. |
| SC-03 | OPEN | 0.0.4 | Schedule expansion | Season/effective date windows, one-off flights, advanced frequency and return rotation, flight-number reuse rules, multi-leg services. Current local weekday duplicate rule intentionally conservative. |
| SC-04 | VERIFY | 0.0.4 | Next release | Device test editor/search, save/restore, edit/enable/disable/delete, local/UTC DST previews, all three map modes and active route download/status. |

## v0.0.4a operations and usability
- SC-05 OPEN (dispatcher): honor effective operations model and linked legs, check actual aircraft, timings, turnaround, weekday compatibility and downstream disruptions; no automatic assignment yet.
- SC-06 VERIFY: direct type addition, immediate livery save, founding and existing-airline mode selection, explanations, overrides, return numbering including collisions and overnight suggestions, chain persistence, legacy save migration and hub change restrictions. Preserve final confirmations for purchases/deletions/refits. Full v0.0.4 acceptance still pending.
- UX-01 OPEN (ongoing): remove redundant selection confirmations as new modules are added; retain deliberate commits for financial or destructive actions.

## v0.0.4b
- PL-06 VERIFY: IndexedDB closing-connection recovery, retry before transaction creation only, both saves and infrastructure. Test iOS background/resume, schedule save, backup and cross-tab conflict; do not clear user storage. Owner screenshot showed v0.0.4; acceptance of 0.0.4a still pending.
- SC-07 OPEN (0.0.5/0.0.6/0.0.13/0.0.16): persisted directional airport/model block history and robust prediction helper implemented. Wire recordCompletedBlock to actual completed OUT/IN flight events atomically; exclude cancellations/diversions, enforce stable completion identity, separate simulation and observed sources, validate API permissions before IF observations. Extend to taxi-out, airborne, taxi-in and turnaround measurements, routing/weather/season context, confidence and data invalidation. Do not feed planned estimates as observations. Manual schedules override predictions; existing departure times unchanged. Current tests fixture-only.

## v0.0.4c ground timing
- SC-07 expanded: optional event timestamps and phase prediction implemented, airport/type readiness learning and type-dependent turnaround defaults wired into return suggestions. Actual events still need simulation/IF integration; collector must verify same-aircraft previous IN and actual service readiness, record true delay causes only, and never treat planned estimates as measurements. Separate actual gate occupancy from readiness/idle time. Keep manual scheduled departures unchanged.
- GO-01 OPEN (0.0.13 / dispatcher): detailed parallel servicing dependency model (deboarding, cleaning, catering, fueling, bags/cargo, boarding, checks), variable pax/cabin/load/flight length, boarding doors, airport resources/stands, staff, late inbound and ATC delays; use critical path, not sum of parallel tasks. Distinguish predicted vs planned vs actual turnaround. Learn boarding and individual service task durations with confidence. Handle irregular/overnight parking and cancellations separately; actual delay propagation at rotation assignment. Current boarding and turnaround defaults are provisional planning allowances.
- GO-02 VERIFY: device review of type-dependent return suggestion, boarding included in turnaround, phase display and legacy saves. Previous v0.0.4b IndexedDB recovery remains pending practical verification.

## v0.0.4d ground profiles and airport preferences
- GO-01 partially implemented: per-owned-type editable service profile, validated sequencing, type-wide learned recommendations, custom profile used in rotation suggestion. Actual task simulation and learning remain open; no per-airport custom service time required. Defaults are conservative game assumptions.
- SC-08 VERIFY: owned-only type selection and action enforcement, preserve existing schedules with unowned types until repaired; dispatcher must intersect allowed types with owned fleet. Test existing and newly bought types, legacy schedules, backups and custom turnaround suggestions.
- GO-03 OPEN (0.0.13): selectable preferred arrival/departure taxi routes by airport/runway direction/type; real connected graph path from actual runway exit/entry to actual assigned stand, validate ordered taxiway preferences, direction, width, aircraft size, disconnected geometry and refresh invalidation. Travel time = actual path distance / 20–25 kt configurable moving-speed assumption plus turns/stops/pushback/ATC/waiting; no guessed links or constant speed on turns. Learn actual taxi measurements separately. 
- GO-04 OPEN (airport management / economy / 0.0.13): select named mapped aircraft parking positions and associate terminal gate labels only where verified. Acquire simulated preferential usage rights/lease with cost, term, capacity/time window and compatibility; not real-world ownership or runway slots. Prefer available suitable contracted stands, then alternative; no overlapping assignments; distinguish passenger gate from physical stand. Pricing and financial ledger, occupancy, scheduling and map route assignment pending.

## v0.0.4e airport preference follow-up
- GO-03 partially implemented: visually selected ordered taxiways, physical stand and shared runway connection, optional type/direction preference, connected route preview and geometric moving time at configurable 20–25 kt; actual route assignment, per-runway-end validation, geometry refresh, aircraft width/stand compatibility, pushback, turns/queues and taxi learning remain open. No route fabricated when a stand lacks shared OSM node.
- GO-04 partially implemented: preferred mapped parking positions persisted per airport (free, no exclusive rights). Paid gate/stand agreements, fees, terms, actual gate/stand association, slot/time windows, ledger, occupancy and preferred stand selection still OPEN. Distinguish airport runway slots from terminal stand usage rights. No finance changes yet.
- GO-05 VERIFY: iPhone map selection, path rendering, arrival/departure and one-way restrictions, saved preferences, reopening after refresh, disconnected stands, backups. v0.0.4d Pages build confirmed successful; owner acceptance still pending.

## v0.0.4e owner acceptance — 2026-12-03
- Pages workflow for commit d3b6b258addb7d2dc02b10c5310304933981544a completed successfully.
- Owner reports 25/26 practical checks passed, zero failed, one open: automatic increment of return flight number (SC-06). Test outbound 100 with 101 unused; Create return should suggest 101, or the next unused numeric flight number if occupied.
- Accepted on device: v0.0.4e display; no IndexedDB error in tested workflow; owned-only A318/A320 type selection and immediate addition; editable ground diagram, dependency validation, persisted A318 60-minute and A320 70-minute profiles; outbound save, return suggestions 11:00 and 10:20, map routes; connected taxi route selection/rendering, speed calculation, saving/reopening, preferred stands and persistence; reload of fleet and schedules and unchanged balance.
- PL-06, SC-08, GO-02 and GO-05: practical checks above passed; untested background/resume stress, cross-tab conflict, backups, legacy migration and disconnected/changed map geometry remain verification gaps. Actual aircraft assignment, paid stand agreements, operational taxi/ground simulation and measurement collection remain open. No full v0.0.4a or v0.0.4e acceptance claim until outstanding checks are resolved.

### v0.0.4g — Hub parking policy and partial arrival taxi preferences
- Homebase defaults to all mapped parking stands preferred, with optional per-airport manual/all override and exclusions. Preserve manually saved lists across policy changes. Passenger gate markers are not physical stands.
- Arrival taxi routes may end at a selected mapped node on the final preferred taxiway without selecting a stand. Store the handoff way and node; only calculate the fixed prefix.
- Dispatcher follow-up: select a compatible, reachable, available preferred stand; evaluate occupancy and alternate continuation from the handoff using mapped network directions; avoid assuming a geometric connection. Partial departures and dynamic ground movement remain future work.

### v0.0.4h — Preferred taxiway networks
- Default taxi preference mode is a flexible network of unordered marked taxiways, separately scoped to taxi-in/taxi-out, optional runway/end, and optional owned aircraft model. Multiple branches are alternatives, not mandatory legs. Existing full and partial routes remain compatible.
- Routing helper uses weighted shortest path: non-preferred segments cost 2× distance; reported distance/time are physical, not weighted. Honors mapped direction, accepts blocked ways from future dispatcher and can evaluate mapped runway connections. Specific runway/end profiles override generic profiles; no live traffic feed or stand allocation yet.
- Dispatcher must pass actual runway direction, eligible stand and known exit when available; dynamically evaluate remaining connected options, occupancy and conflicts. Never interpret preferences as clearance or permission to cross runways.


## FlightOps next architecture — guided operations and compact mobile UI (2026-12-03)
Status: OPEN; roadmap decision proposed from owner feedback. Retain v0.0.4h as working baseline. Do not equate this specification with implemented functionality. Reorder upcoming work so the UX and purchase workflow foundations precede the dispatcher; preserve the existing 0.0.5 dispatcher milestone after those foundations.

| ID | Target | Requirement and acceptance criteria |
|---|---|---|
| UX-01 | 0.0.4i / UX foundation | Map-first, mobile-first application shell. Proposed primary navigation: Map, Flights, Fleet, More (financial overview accessible without scrolling); remove duplicated menus and placeholder modules from normal user flow. Compact header, consistent back/done actions, context-sensitive bottom sheets or focused full-screen workflows; only relevant primary action and essential status by default. Detailed diagnostics, OSM provenance and advanced settings available on demand, not removed. Touch targets and safe-area handling on iPhone, no horizontal overflow or long repetitive help text. |
| UX-02 | 0.0.4i | Guided onboarding: select airline, difficulty and game settings/operations model, select homebase, review/found, open map. Homebase required before founding; confirmation explains permanence. Lock the original homebase in state/action validation as well as UI; never merely hide the edit button. Preserve existing airline, fleet, finances, route and ground preference data; existing saved homebase becomes original homebase, legacy founded saves with no homebase get a one-time selection. Future additional bases must not change the founding homebase. |
| UX-03 | 0.0.4i | Contextual next-step CTA on map for empty fleet, then create first route; after purchase return to map; completed actions remain accessible manually. No forced repeated tutorial; persist progress or derive from state. From an airport/route on map, open context sheet and route wizard directly with airports prefilled; retain hub paired schedules, timezone and turnaround validation. Keep manual edit, back/cancel, confirmation, and clear recovery from unavailable data. |
| FL-04 | 0.0.4j / aircraft acquisition | Order wizard: choose eligible model, choose manufacturer options that are actually offered for that variant (engine, wingtip/sharklets where applicable, other equipment), cabin layout and livery/registration, show itemized base price/options/total/balance, review and confirm, return to map. Defaults and options are per model; no impossible combinations or generic fictional engine/wingtip availability. Explicitly label provisional game prices, not real manufacturer quotes. Validate canonical prices and selections in transaction; do not charge on preview or cancel; persist configuration and price breakdown, preserve legacy aircraft and saves without invented options. IF capability separate from in-game config; do not assume selectable manufacturer options are supported in IF. Later retrofits separately priced and subject to feasibility. |
| SC-09 | UX foundation then 0.0.5 | Compact route creation: choose destination from map, suggest operating pattern, available aircraft, flight number, block time and return time; preview both legs together. Allow manual overrides with validation and preserve advanced settings behind disclosure. Automatic assignment is a separate dispatcher step, not an assertion that a schedule has an aircraft. |
| GO-06 | 0.0.5 dispatcher / 0.0.13 ground | Treat taxi-in and taxi-out preferred networks as soft, unordered alternatives; choose route jointly with assigned suitable free stand, actual runway/end/exit and travel direction. Owner example EDDM 26L: S7/S8 are alternative apron entrances; stand position and congestion determine entrance; E2/W2 may allow crossover when mapped. These labels are illustrative owner input, not verified airport routing or operational guidance. Do not require a fixed handoff or all selected ways. |
| GO-07 | 0.0.13 ground traffic controller; interface in 0.0.5 | Central simulation-only ground traffic manager (not full ATC). Track segment/intersection occupancy and time-window reservations, aircraft direction, size/clearance and planned movements; distinguish compatible following traffic from opposing conflicts. Evaluate ETA with estimated waiting, physical length and preferred-network cost; choose alternative path or hold if shorter/better, not always reroute. Example: opposing outbound on S7 -> arrival may use S8; use stand-side entrance if clear, alternative apron crossing if valid. Replan before conflicts, never teleport or cross occupied/conflicting segments; release reservations on exit, prevent circular waits/deadlocks/starvation, use deterministic priorities and bounded replanning. Respect one-way, missing graph data, blocked segments, runway restrictions; if no safe path hold and show actionable reason. Simulation aircraft only unless future verified IF traffic integration supplies sufficiently reliable positions; no assumption of real-time external traffic or ATC authority. |
| GO-08 | 0.0.13 | Automatic preferred stand assignment with size/type compatibility, current and predicted occupancy, turnaround reservation, gate eligibility and reachable taxi network; allow manual override subject to conflicts. Prefer available stands, not exclusive ownership. Jointly evaluate taxi-in and taxi-out flows and update estimated taxi duration; show compact status/reason only, expandable details for troubleshooting. |

Suggested implementation sequence (not a promise of version dates): 0.0.4i compact shell + onboarding + homebase lock and save migration; 0.0.4j guided aircraft acquisition and map-first route workflow (split into additional patches if needed); 0.0.5 aircraft dispatcher; later ground traffic simulation milestone implements actual dynamic segment reservations and movements. Existing v0.0.4h network routing helper is a foundation, not live traffic management. Verify each patch independently with automated regression tests, CI and owner iPhone acceptance before advancing.

### v0.0.4i — initial guided UX implementation
- Five founding steps including airport selection before review; permanent homebase enforced by state transition. Legacy homebase-less profiles can select once; pre-existing saved bases are retained. Updated affected tests.
- Compact four-tab navigation, map next-action guidance, map-to-schedule creation with selected destination, direct Flights schedule access, map return after purchase, condensed market and airport details, diagnostics/planned modules behind disclosure. Existing dispatcher, ground and manufacturer-option requirements remain open. Owner mobile acceptance and build verification pending; visual refinement after screenshots.

### Screenshot-driven UI reference and compact aircraft map (2026-12-03)
- UX-04 OPEN: owner reference screenshots of Airline Simulator establish compact dark UI, map-first navigation, manufacturer → family → variant market, fleet grouped by type, route → rotation → leg drill-down. Use original FlightOps visuals and appropriately licensed assets; do not copy source imagery or UI verbatim.
- UX-05 OPEN (aircraft configurator): purchase summary with registration/livery, actual model range/seat limit, configured cabin summary, available manufacturer options, live itemized price, quantity and final confirmation. Use defaults; allow saving/loading reusable configuration templates per compatible model/variant, unique registrations and transactional affordability checks for batch orders. Separate cabin editor with class counts and draggable class boundaries, auto-fill remaining Economy, class-specific seat type, pitch, width and abreast layout when supported by verified physical data. Preserve existing cabin capacity rules until physical layout model is validated; never present estimates as certified seating limits. Expand details on demand; manufacturer-specific options and prices follow FL-04. Optional comfort scores must be explicit simulation metrics.
- MAP-01 OPEN (dispatcher / moving aircraft display): use original simplified, model-specific top-down vector silhouettes (fallback by family/engine/wing layout for unknown models), rotated by actual simulated heading; distinguish jet/turboprop and narrow/widebody including four-engine types. Scale icons within legible screen-size limits; do not imply real footprint at world zoom. Compact aircraft labels: IATA origin → destination (ICAO fallback when IATA absent), optional flight number and registration; no persistent speed/altitude/aircraft type/status paragraphs. Default low-density label mode, zoom-aware visibility, screen-space collision detection, selected aircraft priority and optional settings for labels. At busy zooms hide overlapping labels (not aircraft unnecessarily); selected aircraft opens compact details with flight phase, type, altitude, speed, progress, ETA, delay and rotation where actually available. User's fleet only by default; separate traffic layers if data later becomes available. Do not invent aircraft positions or claim live IF/real-world tracking. Keep map responsive for large fleets; test hundreds of symbols, dense airport clusters, mobile touch selection, heading update, and fallback labels. Keep current map providers; no requirement to copy FR24 map tiles or assets.
- CI: v0.0.4i Pages workflow 47081920713 completed successfully; owner device acceptance remains pending.

### v0.0.4j — compact market, fleet and flight workflow
- Group catalog by manufacturer and family, fleet by model, schedules by airport pair and explicit returnOfId links; separate route and flight views, preserve individual leg edits, return/chain creation, activation and deletion. Suggest unused flight numbers; do not infer rotations for legacy unlinked legs.
- Three-step purchase options/cabin/order, model-specific verified initial equipment catalogue, provisional game surcharges for equipment and premium cabin, canonical total, atomic orders up to 50 distinct registrations, named per-model configuration templates and reuse of owned configurations. Preserve original acquisition cost and legacy records; post-purchase refit pricing still open. Source URLs in aircraftOrder.js. Manufacturer catalogue is partial and independent of IF support.
- Compact cabin class disclosure and proportional game-space display, economy autofill preserved. Physical seat rows, pitch/width, class-boundary drag, detailed visuals and validated manufacturer-option coverage remain open. No aircraft icon assets or simulated positions until reference drawings and dispatcher are ready. MAP-01 remains open.
- Added regression tests for batch purchasing, configuration persistence, route grouping, explicit rotations and aircraft family grouping. Owner iPhone verification pending.

### v0.0.4j.1 — route frequency display
- Route and network UI count explicitly linked outbound/return rotations once per operating occurrence; standalone legs count separately. Unequal active frequencies count the unmatched departures as independent flights. Preserve directional schedules and internal network data; remove duplicate leg-count label. Regression test: daily paired rotation = 7 flights/week, two = 14.


## v0.0.4j.1 review — 2026-12-03
- CI: Pages workflow 47087730759 completed successfully for ac91997828d5f2819f0fe578705984349b38e33c. Owner confirms corrected weekly flight-frequency display works. This is acceptance of the frequency correction only, not full v0.0.4j or prior release acceptance.
- Proposed closeout sequence for owner decision (not yet implemented or approved): 0.0.4k aircraft database/configuration readiness (AC-01–03, FL-02, acquisition options); 0.0.4l compact UI/workflow polish (UX-01/04/05, SC-09, registration suggestions from original FL-04); 0.0.4m final device regression and save/infrastructure verification (FL-03, CB-04, SC-04/06/08, GO-02/05, AP-02/06/07, PL-01/04/06). Split as necessary; do not make a comprehensive physical cabin layout or complete global airport coverage a prerequisite for the initial dispatcher. Explicitly limit dispatch eligibility to verified or transparently provisional supported aircraft/operations, rather than invent missing data. Remaining physical cabin modeling (CB-01) must be addressed before operational capacity/demand; pricing/refits remain economy/maintenance work. MAP-01 stays with 0.0.7, reference silhouettes may be prepared independently. 0.0.5 dispatcher remains the next major milestone.
- LIV-01 | DEFERRED | origin 0.0.4j.1 | target very late, after core simulation/integration milestones; exact version not assigned. Owner requests customizable aircraft livery creator. Proposed acceptance: original or authorized per-aircraft templates and editable base colors, fuselage/tail/engine/wingtip paint regions as supported, text/logos/registration, layers, placement/scale/rotation, preview, reusable named liveries, assign to compatible fleet aircraft and persist/export/import with stable custom IDs distinct from official IF livery IDs. Start with FlightOps-only side-view graphics; optional 3D preview only if suitable model assets and rights exist. Respect trademark/asset permissions and image-upload security/storage limits. No implication that custom FlightOps liveries can be uploaded to or rendered in Infinite Flight; any external integration requires explicit supported capabilities and permissions (AC-06). Do not implement now.


## v0.0.4k aircraft catalog audit — owner screenshots, batch 1 (2026-12-03)
- AC-01: compared all 12 owner-supplied Infinite Flight aircraft selection screenshots (IMG_8180–IMG_8191) against the 51 stable model IDs in src/aircraft.js. 50 names explicitly legible and matched; no unmatched new names. C-130J-30 is the only existing ID pending explicit label verification: third Lockheed aircraft visible in IMG_8189, label clipped. No model removal or ID changes. This confirms the displayed roster only, not IF API IDs, technical performance, complete liveries or market eligibility.
- Confirmed counts (matched / catalog): Airbus 14/14, Boeing 16/16, Bombardier 6/6, Cessna 2/2, CubCrafters 1/1, Daher 1/1, Embraer 2/2, Fairchild Republic 1/1, Lockheed Martin 2/3 (catalog maker currently Lockheed), McDonnell Douglas 4/4, Piper 1/1. Current market eligibility unchanged: 40 models, 37 passenger and 3 cargo.
- Next: AC-02 individual livery selection screenshots, starting with A220-300; record exact display names and variants per model, distinguish historical/special/generic liveries, preserve existing local IDs, do not claim unobserved liveries are missing or assign IF API IDs from images. Track completeness separately for each model and commit verified batches. AC-03 performance/specification and configuration verification remains a separate workstream. No screenshots copied to public repository.

### v0.0.4k roster audit — complete, passenger-first scope
- Owner supplied IMG_8192 showing the previously clipped C-130J-30 label. All 51 existing stable aircraft model IDs are now matched to the owner's 13 Infinite Flight selection screenshots; no additional models observed. AC-01 roster-name audit complete for this snapshot; API IDs, ICAO verification, technical data and livery completeness are separate tasks.
- Owner explicitly prioritizes passenger airline operations. Focus AC-02/03 and manufacturer configurations on the 37 passenger market models first (Airbus 14, Boeing 14, Bombardier regional 5, Embraer 2, McDonnell Douglas 2). Retain all 51 database records including 3 dedicated freighters and 11 reference-only aircraft. Defer detailed non-passenger livery/performance audits; no deletion, stable-ID changes, or alteration of existing purchase eligibility in this documentation-only update. Cargo operations remain a later milestone.
- Next evidence batch: A220-300 livery selection. Track passenger livery completion 0/37 from the new screenshot audit.

### v0.0.4k — passenger livery screenshot inventory
- A220-300 (IMG_8193–8196): 23 display names: Air Austral; Air Baltic; Air Baltic - Estonian Flag; Air Canada; Air Canada - Retro; Air France; Air Manas; Air Tanzania; Air Vanuatu; Airbus; Bombardier; Breeze Airways; Delta Air Lines; EgyptAir; EgyptAir Express; Generic; Ibom Air; Iraqi Airways; ITA Airways; JetBlue; Korean Air; QantasLink; Swiss International Air Lines.
- A318-100 (IMG_8197–8199): 16 display names: ACJ - Livery 1; ACJ - Livery 2; ACJ - Livery 3; ACJ - Livery 4; ACJ - Livery 5; Air France; Airbus - New; Airbus - Old; Avianca; British Airways; Frontier; Generic; Infinite Flight - 2015; Infinite Flight - 2018; Mexicana; Tarom.
- Progress: 2/37 passenger models inventoried, 39 visible livery entries. Retain ACJ, manufacturer, simulator and generic variants distinctly; availability in IF does not establish real-world operator status. Evidence inventory only; application catalogue changes and stable-ID reconciliation remain pending. Next: A319-100.

- A319-100 (IMG_8200–8205): 32 unique display names: Air Berlin; Air Canada; Air Canada Rouge; Air China; Air France; American Airlines; Azerbaijan Airlines; British Airways; Brussels Airlines; Cebu Pacific; Croatia Airlines; Delta Air Lines; Drukair; EasyJet; Eurowings; Generic; LAN; LATAM; Lufthansa; Northwest Airlines; Qatar Airways; S7; Saudia; Scandinavian Airlines - Retro; SilkAir; Swiss International Air Lines; TAM; TAP Air Portugal; TigerAir; Tunisair; Volaris; Volotea Airlines. Final screenshot repeats TAP Air Portugal, TigerAir and Tunisair; counted once each. Progress: 3/37 passenger models inventoried, 71 visible livery entries. Next: A320-200. Evidence inventory only; application catalogue integration pending.

- A320-200 (IMG_8207–8216): PARTIAL, 60 unique display names: Aegean Airlines; Aegean Airlines - 2020; Aer Lingus; Aer Lingus - 2019; Aeroflot; Air Arabia; Air Busan; Air Canada Jetz; Air France; Air India; Air New Zealand; Air Serbia; Air Zimbabwe; AirAsia; Alaska Airlines; Allegiant Air; American Airlines; Austrian Airlines - Star Alliance; Avianca; Azul; Batik Air; British Airways; China Eastern; Citilink; Delta Air Lines; DutchBird; EasyJet; EasyJet - 2015; Edelweiss Air; Eurowings; Frontier - Alberta and Clipper; Frontier - Colorado; Frontier - Hugh the Manatee; Frontier - Ozzy; Frontier - Sheldon; Generic; IndiGo; Infinite Flight - Pride 2022; ITA Airways; ITA Transportes Aéreos; Jazeera Airways; JetBlue; JetBlue - Shantay; JetSMART; Jetstar; LATAM; Lauda Europe; Libyan Airlines; Lufthansa; Lufthansa - 2018; Pakistan International Airlines; Pakistan International Airlines - 2017; Peach Aviation; Pegasus Airlines; Pelita Air; QantasLink; Scandinavian Airlines; Sky Airlines; Spirit Airlines; Spirit Airlines - 2014. Owner states two additional screenshots remain. Do not mark model complete until final batch is received and deduplicated. Running evidence count: 131 entries, 3/37 completed passenger models plus partial A320-200. Application catalogue integration pending.

- A320-200 completion (IMG_8217–8218): 11 additional unique display names: Super Air Jet; TAP Air Portugal; Turkish Airlines; United Airlines; US Airways; Virgin America; Vistara; VivaAerobus; Vueling; Wizz Air; WOW Air. Together with IMG_8207–8216 this completes the owner-provided A320-200 inventory at 71 distinct liveries. Progress: 4/37 passenger models inventoried, 142 model-specific livery entries total. Next: A320neo. Evidence inventory only; application catalogue integration pending.

- A320neo (IMG_8219–8224): 35 unique display names: ACJ 1; ACJ 2; Aegean Airlines; Aer Lingus; Air China; Air India; Air Seychelles; AirAsia; Airbus; ANA; Avianca; Azul; British Airways; Brussels Airlines; China Eastern; Citilink; EasyJet; Edelweiss Air; Eurowings; Flynas; Frontier - Flo; Generic; Iberia - oneworld; ITA Airways; Jazeera Airways; JetSMART; Lufthansa - Lovehansa; Lufthansa City; Malta Airlines; Pegasus Airlines; Scandinavian Airlines; Spring Airlines; Swiss International Air Lines; Volaris; Vueling. Preserve exact IF labels, including Malta Airlines and Lufthansa City; ACJ variants, manufacturer and Generic remain distinct. Progress: 5/37 passenger models inventoried, 177 model-specific livery entries total. Next: A321-200. Evidence inventory only; application catalogue integration and external IDs pending.
