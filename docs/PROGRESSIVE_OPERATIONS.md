# FlightOps Core Refactor — Progressive Operations Engine (POE)

Baseline: v0.0.6c.9c.7, CI/Pages run 48031748434 passed; owner acceptance of the specific Stuttgart pushback and waiting cases remains open. Audit scope: 261 non-generated src/test/scripts JS/TS/TSX/MJS files at baseline; focused source inspection of dispatcher, scheduling, motion, traffic and worker modules, not a complete dead-code/duplicate-symbol proof.

## Authority boundaries

| Owner | Owns | Does not own |
|---|---|---|
| Rotation planner | dated daily/rolling 7-day tail assignments and estimated availability | taxi paths, runway slots, gate clearance |
| Handling | turnaround tasks, boarding, departure readiness | motion |
| Apron | stand release, mapped pushback and actual release pose | future runway slot |
| Ground/AFC | current path, pose, velocity, nearby protected areas, conflict resolution | entire taxiway locks, runway takeoff clearance |
| Tower | actual ready queue, line-up/takeoff/landing/crossing authority | forecast assignment |
| Flight/arrival | airborne motion, approach, exit, taxi-in and actual on-block | premature completion of next rotation |

STD = scheduled off-block; ETD is a forecast, actual OUT/OFF/ON/IN written once. Suggested boarding default STD−40 min for narrowbodies, configurable by type/handling profile; 30-minute preparation indicator is legacy, not actual boarding. Boarding must not begin before required inbound/service prerequisites. Do not double-count boarding inside existing turnaround profiles. Pushback requires readiness and physical clearance; plan pushback exit direction against current geometry/flow and preferences, commit final taxi path from actual release pose, not old stand node. Forward-only stands skip pushback. Taxi follows permitted/preferred network, shortest reasonable route subject to physical traffic and direction; avoid replan churn. Tower queue is based on actual readiness at holding point; FCFS default, later transparent bounded operational exceptions and landing priority. No absolute future runway slot assigned when schedule/boarding is created. Arrival planning remains estimates until phase boundaries.

## Initial code disposition (not deletion proof)

- KEEP unchanged: aircraft models/dimensions/icons, 5 m per side protected envelopes, infrastructure data/cache/stand repairs, EDDS K/Y entry rule, airport preferences, route graph and one-way restrictions, storage/worker/catch-up architecture.
- REUSE/refactor: aircraftFootprints.js (geometry and braking), taxiDynamics.js, smoothGroundMotion.js (curve geometry/kinematics; no immutable whole-flight trajectory as live authority), standDeparture.js, groundArrival.js, gatePlanning.js, runwayPlanning.js, runwayFlowPlan.js, flightPerformance.js, groundTiming.js, schedule.js.
- SPLIT: dispatcher.js (snapshot codec, dated schedule, legacy forecast, live state, presentation); weeklyRotation.js and dispatchAssignments.js currently separate projection paths, converge on one new planner after comparison. groundTraffic.js mixes route metadata/UI with old traffic detours; extract metadata and keep it. runwayReservations.js has useful physical runway identity/geometry, but future booking is legacy policy.
- RETIRE after replacement and reference audit: followingDeparture.js, dynamicTaxiRouting.js traffic blocking portions, corridorReservations.js, junctionReservations.js, footprintReservations.js prospective conflict policy, labRunwayQueue.js retrospective slot repair. Preserve any shared validators/route data and legacy save decoding until migration verified. Old followingTraffic/holdingTraffic/deadlockRecovery/isolated labs are test references, not necessarily duplicate or dead. Do not delete merely because AFC mode does not call them.
- UNVERIFIED: full repo duplicate exports, reachability incl. dynamic imports, service-worker/assets, older save fixtures, UI and scripts. Run complete graph/coverage audit before removal; tests that exercise obsolete semantics are moved to compatibility tests or replaced by equivalent new behavior tests, not deleted to obtain green CI.

## Migration order

1. POE-01: isolate legacy codec and dated schedule event generation without changing public imports or old save format. Add deterministic read-only 7-day rotation planner, compare against real duty board and lab schedule; no live activation until tests pass. Planned rows contain only schedule IDs, assigned tails and estimates. Start with strict punctual feasibility; late recovery/reassignment policy follows.
2. POE-02: versioned operational state and event queue, authoritative checkpoint and immutable recorded milestones. Integrate handling/boarding readiness in full-day lab first. Simulated time only, stable event ordering and migration/drain policy for active legacy flights.
3. POE-03: mapped pushback and actual release pose; route search from release pose, respect preferences; verify EDDS near-junction regression with exact stands and routes, no artificial detour.
4. POE-04: AFC live fixed/adaptive deterministic motion step, protected boxes of moving/parked/pushback/arrival aircraft, swept turns, simultaneous decisions, local spatial index, braking and deadlock resolution; no legacy taxi reservations in POE mode. Explicit stop/recovery on missing geometry; bounded route reevaluation.
5. POE-05: live tower queue, actual hold arrival and eligible readiness, runway occupancy only around actual movement and necessary approach/clearance buffers; separate departure/arrival/crossing coordination, no starvation; multiple line-up only where supported.
6. POE-06: integrate flight and taxi-in, actual gate-in/turnaround, delay propagation and limited replanning of unstarted assignments, persist/restore and offline catch-up; full-day EDDS 36/108 and EDDM 102/264, both runway flows, 1× and accelerated/replay equivalence, diagnostics and iPhone acceptance.
7. POE-07: reference/duplicate audit and actual legacy removals after parity; migrate existing saves without teleporting or losing history, retain required codecs; consolidate developer test surfaces while keeping baseline evidence. Normal game switch only after explicit acceptance and rollback path.

This commit is stage 1 foundation, not a complete rewrite. Production and full-day dispatcher behavior unchanged; existing 30-min countdown not altered. New planner not wired to live UI or saved assignments yet. No source files removed prematurely. CI and device acceptance for refactor pending.
