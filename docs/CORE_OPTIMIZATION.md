# Core Optimization & Playable Foundation
Owner scope 2026-12-27. Audit reference 9464f0231a94eee6c2b229a59f60ec4c38b1e945; reviewed main 07bfc2ea46bb7919bdc32c7cf53b7caf109baefb (three later commits, same version 0.0.6c.233).
This is an active roadmap, not a replacement for DEVELOPMENT_BACKLOG.md or AGENTS.md. All BASE-01–06 / CORE-001–005 acceptance gates remain in force. POE sole movement authority, English UI, kg weights, no fabricated OOOI, no silent save/source migration, no weakened runway/traffic protection. New optional features deferred. Update exact status, tests, SHA and blockers on every increment; owner device acceptance is separate.

## Current baseline
- Native admission is no longer empty: MMMX and MMMY, precisely one B777-300ER, limited stand/runway combinations and pinned package hashes. EDDM not admitted. Native browser acceptance and Pages at 07bfc2e succeeded; broader fleet/airport acceptance and physical iPhone acceptance open. Existing source-pinned legacy saves remain unchanged.
- Replay still capped at 60 simulated minutes in savedAirlineTrial.js and airlinePilot.js, 1s movement resolution. At 6000 min at least 100 blocks and potentially 360000 ticks, not a measured breakdown. Geometry signature serializes actual geometry/procedures each replay; native validation repeats; full input state and full durable checkpoint, response delta for unchanged complete records and ground package reuse already exist.
- History cap 10000 in rollingAirlineTrial.js, booking and economics reconcile historical records. No full performance baseline or owner save available. Test gates must remain separate from publishing until explicit release-policy clarification; owner requests improved automatic QA, not silently changing Pages deployment prerequisites.

## Phase 1 — P0 performance / persistence
| ID | Status | Scope and acceptance |
|---|---|---|
| PERF-001 | IN PROGRESS | Instrument existing diagnostics, separate worker compute, environment, encode/decode, movement/copy, planning, fares/bookings/economy, durable storage and UI. Export device report. Add controller/pathfinding/GC/memory/React and validation breakdown, real before/after replay with identical state and hardware; 6000-minute baseline still open. |
| PERF-004 | IN PROGRESS | Versioned immutable ground/procedure packages and reusable signatures; detect changed/mutated packages, verify exact signature parity and source/revision boundaries. |
| PERF-005 | IN PROGRESS | Persistent worker authority, revision-bound actions/deltas, restart and conflict recovery; no lost actions or double authority. |
| PERF-006 | IN PROGRESS | Profile clone/scans; copy-on-write and indexes only with parity/immutability evidence. |
| PERF-007 | IN PROGRESS | Split active/future/recent records from archive/ledger/stats, preserve queries and operative references; atomic migration/backup and replay; remove caps only after verified safe architecture. |
| PERF-008 | IN PROGRESS | One redundant net aggregation pass removed; true incremental demand/bookings/settlements and stable transaction journal remain open; validate idempotence/cash/restore. |
| PERF-002 | IN PROGRESS | Hybrid events/adaptive steps for idle/cruise etc., retain 1s physical/conflict phases, deterministic differential replay with all events/OOOI/positions/clearances. |
| PERF-003 | OPEN | Adaptive bounded replay batches, progress-only messages, durable intermediate revision checkpoints, interrupted/timeout recovery, no repeated committed work. |
| PERF-009 | OPEN | Optimize existing spatial indices, airport-local conflict/pathfinding/ownership; preserve 5m footprint, wake/runway constraints and real-geometry tests. |
| PERF-010 | OPEN | Separate UI wall clock from simulation, local subscriptions/marker interpolation/virtualized lists; iPhone frame profiling. |
| PERF-011 | OPEN | Durable checkpoint based progress, remaining sim time, measured speed/ETA, failure/retry; no speculative completion. |
| SAVE-001 | IN PROGRESS | IndexedDB, migration/backup, revisions, tabs, storage limits and archive; preserve primary/undo separation. |
| SAVE-002 | OPEN | Interrupt every motion phase, finance/catch-up; worker failure, offline restart, export/import and exact replay; no lost tail, OOOI or ledger. |

Suggested targets (not results): small airline 1h <1s, 24h <10s, 7d <60s, 30d <5min on defined reference device; revise after measurements per fleet/hardware. Preserve seconds reference for differential tests.

## Phase 2 — P0 native operations (parallel only for blockers)
| ID | Status | Scope and acceptance |
|---|---|---|
| XP-001 | PARTIAL | Limited MMMX/MMMY B77W admitted; broader verified model/stand/runway pairs, EDDM, normal player onboarding and exact source evidence remain. |
| XP-002 | PARTIAL | Native network-only acquisition wired; prove no duplicate/download-on-map requests, cache limits and operational retention. |
| XP-003 | OPEN | Inventory active vs migration/fixtures/basemap OSM; remove active paths after native parity, explicit safe stand/pose migration, never teleport. |
| OPS-001 | OPEN | Actual repeated multi-week rotations, meaningful failures, no unresolved deadlocks/retry stalls; reassess recent test evidence. |
| OPS-002 | OPEN | B789 Gate67 actual source/stand/pose, mapped pushback and retry; owner export required to diagnose exact case. |
| OPS-003 | OPEN | Bounded deterministic conflict recovery, physical forward movement, no unsafe rerouting or artificial motion. |
| OPS-004 | OPEN | Ground/Tower, crossing, wake, departures/arrivals/exits and actual full clearance; real mixed traffic. |
| OPS-005 | OPEN | A–F/geometry/ETA reservation ~20min, actual release, terminal alternatives, no double assignment. |

## Phase 3 — playable airline core
| ID | Status | Scope and acceptance |
|---|---|---|
| GAME-001 | OPEN | Own airline identity, codes, registration, logo/color/livery defaults, homebase and safe existing-save compatibility. |
| GAME-002 | OPEN | Guided next actions and clear admission/capital/schedule blockers. |
| GAME-003 | OPEN | Dynamic tail assignment and linked hub rotations, no double assignment, time zones/UTC, turnaround and delays. |
| GAME-004 | OPEN | Reproducible directional demand, booking curve/classes/capacity, cancellations and labeled estimates. |
| GAME-005 | OPEN | Real simulated IN-based ledger, cash, acquisition/costs/refunds/profit, sandbox and nonprofitable routes. |
| BASE-01–06 | OPEN | Keep original acceptance gates: complete physical ops, rotations, demand, economics, end-to-end loop and actual save/reload/mobile acceptance. |

## Phase 4 — architecture, UI and alpha
ARCH-001–004 (P1, OPEN): POE authority, isolate legacy, split responsibilities only where justified (progressiveLiveLab, main, clockCore, WorldMap, liveAircraftGround); critical types and quality checks, no blanket rewrite.
UI-001–002 (P1, OPEN): actual operations center metrics and Requires Attention, mobile navigation/contrast/touch/selection and catch-up responsiveness.
QA-001–004 (P0/P1, OPEN): real published airport data, artificial schedules only, actual OOOI and financial results; test tiers 1/2/48h, 5/3/72h, 10/5/7d, 25/10/7d, 50/20/14d, 100/30/30d, 250/50/30d (aircraft/airports/duration) only as admitted airports allow. Compare before/after with SHA/hardware/config, replay and memory/latency; separate build, integration, periodic regression and actual device results. Existing native browser workflow independent of Pages. No fake passes. Keep historical backlog; split ROADMAP, KNOWN_ISSUES, CHANGELOG, ARCHITECTURE, TEST_MATRIX, PERFORMANCE, DECISIONS and archive in separate reviewed increments.

## Phase 5 — deferred P2/P3
Livery editor (side view, editable sticker/PNG layers); real AI airline competition, crew, maintenance, cargo, leasing, used market, financing, multi-hub, disruption/weather, SimBrief/Infinite Flight, optional notifications/cloud. No cost-bearing server prerequisite for local gameplay.

## PERF-001 first increment — 2026-12-27
- Added job-scoped compact timings to existing performanceDiagnostics. Worker returns phase totals per request, local fallback uses same scopes, automatic sync merges into existing bounded diagnostic channels. Movement timing includes lifecycle-copy timing; do not sum overlapping measures. Worker compute excludes worker environment preparation and response encoding; request-post is synchronous caller elapsed time, not pure transfer. Roundtrip includes queue, computation and transport. Storage-worker/roundtrip existing metrics retained. UI exports local version, revision, lag, fleet/record/airport counts, browser user agent, simulation/storage modes and last/p95/max rolling samples; no entire save or flight records. No network telemetry. No simulation step/limit/save-schema change.
- PERF-008 small change: accumulate net while reconciling records in existing enumeration order, eliminate separate Object.values/reduce pass. Keep every historical settlement validation and cash update intact. No measured end-to-end speedup yet.
- Node v22.16.0 focused diagnostics unit tests: 3 passed, 0 failed on exact source blob 94c13414249e07d16952ce20ce73ff1adfe8b23a and test blob 3472a7faf8f0d543bd39773a06110e91ab567d56. Local container cannot resolve github.com, so whole repository build and economy regression not locally executed. Added mixed settled/pending economy regression; CI/device pending.
- Next: use actual owner performance export (Developer > Other developer controls > Performance diagnostics > Export performance diagnostics) plus optional untouched Settings > Save & restore > Download backup. For comparable benchmark, use identical save and mapped package/source SHA, target cursor, hardware/browser, record counts, warm/cold state; record elapsed and actual persisted progress, no fabricated results. Profile phase-level hotspots first, then implement immutable verified geometry signature reuse and further controller/storage instrumentation. Do not mark PERF-001 or PERF-008 done.

## PERF-004 first increment — 2026-12-27
Worker-owned geometry prefix cache implemented without changing the saved signature format. Six focused unit tests pass; real native browser CI and device acceptance still pending. Reproduce isolated synthetic benchmark: node scripts/benchmark-geometry-signature.mjs 5000 100. On Node 22.16.0 / Xeon 8370C: 100 full hashes 1317.265 ms, initial cached preparation 44.918 ms, 100 warm hashes 0.445 ms; exact old signature retained. Not a real airport benchmark or 6000-minute speedup. Runway/procedure metadata still hashed each time; native validation unchanged; direct/local fallback full verification. Existing sender identity-based delta contract still requires replacement rather than in-place edits. See DEVELOPMENT_BACKLOG.md for exact test blobs and known unrelated routing regression. Next: use actual owner export, profile native validation/transfer and extend verified immutable package reuse, then PERF-005/006.

## PERF-005 first increment — 2026-12-27
Prior PERF-004 Pages and real native browser acceptance passed. Verified native package metadata/runways now travel once per unchanged package per worker, then references only; shared immutable data guard, exact ground identity, cold restart, fallback for mutable callers, unchanged full activation/admission and save revision checks. Existing diagnostic export includes sent/reused counters. Local 12/12 focused tests (6 prior signature and 6 new transport); isolated synthetic 5000-point envelope JSON bytes 139786 full, 139895 cold, 264 warm, excluding state and ground. Not a structured-clone latency or real catch-up benchmark. Real browser harness checks cold/warm transport while retaining real 48h source-bound POE/reload acceptance; new CI/device pending. Full state transfer, archive and worker authority remain open. See backlog for exact blobs, CI references and risks.

## PERF-006 first increment — 2026-12-27
Prior PERF-005 Pages and native browser acceptance passed. Existing private history sharing extended to initially detached future rows with conservative current/next duty, queue, prior arrival and service protection; copy before activation. Public copies and initial full checkpoint clone unchanged. Added inner lifecycle-copy diagnostic. Five exact-blob isolated tests pass. Synthetic 100-copy benchmark 500 history + 500 future + 1 active: 772.928388 ms previous history-only policy vs 133.240897 ms new on Node 22.16.0 / Xeon 8370C, same contents. Not end-to-end speedup or real flight evidence. Added six linked rotation parity regression and existing real native browser acceptance CI (pending), no Pages gate. Further tail/duty/state/storage copies, archiving, owner device measurements and preexisting regression remain open. See backlog.

## PERF-007 first increment — 2026-12-27
Prior PERF-006 Pages and native browser acceptance passed. Private movement-only archive partitions eligible completed records older than 24 simulated hours, protects live references, keeps wake and handoff history exact, rejoins full checkpoint before all finance/bookings/restore/UI boundaries. No new persisted data format or cap removal. Six exact-blob unit tests pass; synthetic 5021-row, 100 inner-copy benchmark 341.749793 ms before vs 24.007604 ms after split/rejoin, 5000 archived/21 live, identical final contents. Not end-to-end speedup or a real flight test. Real MMMX/MMMY browser checkpoint archive-on/off equality and restore CI added (pending); no Pages gate. Local export reports eligible count and split/join timings. Durable atomic archive/journal, reference/rotation compaction, financial/history query parity, backup/undo/recovery, caps and actual iPhone measurements remain open. See backlog for exact evidence and risks.

## PERF-007 durable storage / PERF-008 legacy accounting increment — 2026-12-27
Prior private archive browser acceptance and Pages passed. Physical IndexedDB v3 stores eligible historical rows in separate key with revision-bound ordered manifest, atomic primary/archive/undo commit, exact unchanged archive reuse, complete public schema-1 backup/recovery. No operational migration or cap change. Six exact local transaction tests and four legacy weight-hint tests passed. Synthetic 5021-row primary write JSON size 4959348 → 149217 bytes with 4956184-byte separate archive retained; warm unchanged archive write skipped; not disk usage or latency measurement. Pinned settlement signature cache rejected due to isolated regression (87.117 ms direct vs 464.905 ms memo for 100000 checks); keep direct modern validation, use bounded verified historic weight hint with full formula recheck and precomputed distance. Real native browser CI expanded with durable archive cold restart, v2 full-save upgrade, actual IDB abort, stale revision, backup/undo and damaged-archive recovery; pending. Full archive read/rejoin/validation, full undo, changed archive rewrite, incremental ledger/booking and caps remain open. See backlog.

## PERF-007 chunked storage / PERF-008 locked demand increment — 2026-12-27
Prior durable archive Pages and native browser acceptance passed. DB v4 splits physical archive by UTC scheduled day into blocks of <=128 rows, independent generation, exact changed-block writes, atomic primary/undo and old layout read compatibility; stale revision rejects before archive reads. Public schema 1 unchanged. Local 18/18 focused tests pass including 12000-row synthetic storage stress. Append one row: archive JSON write 12069161 → 114069 B; primary 389533 → 587993 B; combined 94.36% reduction in this fixture, not actual latency. Fully locked market-date demand skips redundant recomputation; mixed residual logic unchanged. Added demand regression and actual browser chunked/v2/v3 recovery acceptance (pending). Full archive reads/validation and full booking/finance journal remain, no production cap removed. See backlog.

## PERF-002 first hybrid increment — 2026-12-27
Prior chunked archive Pages and native browser acceptance passed. Existing idle jumps retained. For isolated actual Center cruise only, after proving all mapped Ground scopes inactive, reuse preparation for up to 60s with per-second guard and queue/STD/phase/traffic boundaries. All original 1s motion and conflict control remain. Job counters report performed/skipped preparation. Local exact-blob tests 11/11 pass; synthetic quiet-hour two-scope count 7200 → 120 preparations, 3600 second ticks retained, not a latency or flight test. Real MMMX/MMMY on/off full checkpoint parity before/after restart, actual counts and compute timing added to existing independent browser CI (pending). Larger-step motion and adaptive checkpoint sizing remain open; no save/source change.
