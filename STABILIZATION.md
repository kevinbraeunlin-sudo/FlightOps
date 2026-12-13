# FlightOps stabilization — baseline v0.0.6c.78

Feature freeze requested by owner. No new aircraft, AI airlines, or major gameplay expansion until core acceptance evidence exists. Fix reproducible defects; retain save compatibility and clearance rules. A passing build is not equivalent to a passing operation.

Acceptance scope:
- Found airline, acquire aircraft, compatible stand assignment, cabin and livery, schedule and return duty.
- Boarding, pushback, tug attachment/detachment, taxi, hold, runway occupancy, departure, climb, cruise, approach, landing, taxi-in, arrival stand, turnaround and subsequent duty.
- Both legacy and POE engines separately; do not silently migrate owner save. Test mapped departure AND destination, same tail, actual or planned event semantics identified, no fabricated events.
- Parallel moving and parked traffic, local conflicts, stalled aircraft, stand reservations and runway flow changes; recovery without bypassing separation.
- Save/reload mid-flight and mid-tow, midnight/next day, pause, real time and acceleration; repeat replay, stale revision, worker error/recovery.
- Background: airport extraction and package quality, cache refresh, forecast vs committed state, worker/storage queues, offline fallback, update integrity.
- Mobile: vector/raster/offline zoom, edge-visible aircraft and tugs, follow camera, imports, missing assets and performance. Chromium is not iPhone Safari acceptance.
- Diagnostic recorder: persistent event reports, gaps, no false proof of continuous observation; exact timing aggregates.
- Gate criteria: all required planned duties in controlled acceptance fixtures arrive with intended tail, both ground routes mapped, correct final stand and chronology; zero observed incompatible duplicate stand claims, invalid poses, or runway incursions. No unexplained exceptions. Stress and deliberate rejection scenarios reported separately, with evidence. Actual device and representative multi-airport workload acceptance required before expanding scope.

Evidence at baseline: Pages run 49034456665 success (unit tests, build, mobile-sized Chromium, real-map smoke and existing POE multi-day management/CRJ acceptance). Reference run 49005941903 success for 15-minute samples only. New independent legacy test exercises two simulated days and saves with A320neo and CRJ900 against both real mapped airports. Full-day stress, additional fleet types, actual owner data, tug/flight concurrency and device acceptance remain open. No promise of perfect or bug-free software.

## Phase 1 — Purchase and delivery
- Run 49035247250: A320neo and CRJ900 two-day legacy rotations passed all assertions on published Munich/Stuttgart data. Short reference samples also passed; not full-day stress acceptance.
- v79: apply final rollout orientation before initial delivery collision checks, shared between picker and transaction. Recheck selected stands when current occupancy/reservations change. Atomic finite-budget batch purchase, rejection and backup regression coverage. Keep existing stand capacity policy and POE separation rules. CI and mobile acceptance pending.

## Phase 2 — Scheduling and dispatch
- Phase 1 v79 Pages run 49035776945 completed successfully. Device acceptance remains open.
- v80: invalidate saved advisory assignments when operational timing, gate policy or schedule configuration changes. Do not show a stale forecast for a busy or towing tail. Invalidate/recalculate when a newly committed predicted flight diverges; preserve actual flight records. Index dated forecast rows once per checkpoint. Bound persisted signature size to existing save codec limit. Added regression tests for invalidation, no mutation and actual history preservation. Existing late inbound, deadline, same-minute parallel flights and preparation tests retained. No change to 5-minute early departure, 45-minute retry or 30-minute preparation policies. Final CI and actual owner acceptance pending.

## Phase 3A — Concurrent towing and infrastructure interruptions
- Phase 2 v80 Pages 49036624090 succeeded. v81 adds symmetric final parked-pose vs other active tow corridor admission checks in both engines; continue accepting independent transfers, check alternate mapped routes, no assumed completion order. Full path reservation conservative, not a dynamic right-of-way solution. Existing separation and speed limits unchanged.
- Legacy missing/stale geometry retains the last valid pose, step clock and claims, now records a specific hold reason; clear that diagnostic when geometry validates again. Regression checks independent vs destination-blocked concurrent routes, missing geometry and recovery. No change to existing replay or save schema. CI and mobile acceptance pending. v82: repaired two failed v81 regressions (fixture input speed and stale moving-blocker label); POE lab tow markers carry active/hold information consistently with main map; cache compiled immutable regular departure pushback marker geometry. Added per-second mapped pushback/tow regression for CRJ900, A320neo, A350 and A380, including speed/acceleration/braking, final pose and zero speed. Tests pending. Phase 3 remains open: real mixed flight/tow stress, per-step protection evidence, braking and crossing recovery, tug physical envelope and map rendering at maximum zoom.
