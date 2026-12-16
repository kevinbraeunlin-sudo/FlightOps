# FlightOps development rules

- Prefer one authoritative aircraft state, one planner and one movement authority. Reuse shared domain functions; replace obsolete implementations rather than stacking new ones.
- Keep production, experimental and migration paths explicitly distinguished. Never silently fall back; remove legacy only after reference audit, parity and save migration tests.
- Keep geometry, aircraft dimensions and airport-specific profiles independent of scheduling/traffic policy. Preserve the accepted 5 m footprint margin and aircraft visuals unless explicitly requested.
- Work in small, reviewable changes. Separate formatting from behavior changes; do not mass-move files or introduce frameworks without evidence.
- Test deterministic checkpoint replay, old saves, mapped airport fixtures and mobile/offline behavior. Do not equate implementation, CI and owner acceptance.
- Mobile first: current status and next action visible, advanced diagnostics collapsed, no duplicated controls or needless scrolling.
- Ground crossing coordination and acceptance criteria: docs/PROGRESSIVE_OPERATIONS.md. Do not claim real ATC capability.
- Review DEVELOPMENT_BACKLOG.md and update it with evidence and outstanding work.

- Developer airport test map is always live POE; no engine or map source selection. Legacy/scripted are regression fixtures only. Do not silently substitute other states. Share initial parking allocation, never boot legacy dispatcher for POE.

- Owner product decision: scheduled passenger flights are assigned dynamically by the dispatcher from permitted aircraft types, never pinned to a registration by the player. Registration calendars are read-only inspections. Optimize feasible on-time allocation and linked rotations first, then balanced utilization among equivalent candidates; preserve committed duties and deterministic replay. Do not introduce a fixed-tail scheduling mode without a new explicit owner decision.

- Current milestone: playable baseline stabilization. Defer feature expansion (competition, additional management systems, optional extras) until owner acceptance. Prioritize reproducible end-to-end flight operations, actual IN financial settlements, save/reload, and iPhone usability; fix observed blockers before adding features. Never reset or silently migrate the owner's existing airline.

## Release verification (owner instruction, revised 2026-12-14)

- Owner explicitly requests direct main-only development deployments without automated software-test gates. Pages prepares the required airport data, installs dependencies, builds and deploys; do not make automated regression suites a publishing prerequisite. Keep all regression scripts and assertions intact and runnable manually via GitHub Actions. The separate Munich endurance, startup comparison, independent reference and validation workflows are manual-only. Airport data ingestion and its quality checks are unchanged.
- Audit affected code and available focused checks before changes. Distinguish build/deployment success from regression and owner acceptance. Report known failures, skipped checks and remaining risks explicitly; a successful Pages deployment does not establish a tested simulation. Do not remove runtime collision, runway or other simulation invariants. Inspect Pages jobs for the exact commit before reporting live status. Only restore automatic software test gates on explicit owner request.

## Simplification milestone
- Follow docs/SIMPLE_GAMEPLAY.md. One canonical editing location per setting; defaults first, advanced controls optional, no duplicate state or engine. Preserve existing airline and working simulation; rebuild in small reviewable stages. Do not copy another game's art/UI verbatim.

- Owner POE-only decision (v150): normal gameplay and developer live map use POE exclusively. Non-POE saves are archived, exportable and not simulated; explicit eligibility-checked conversion only. Retain historical regression/migration and pre-start parking adapters until verified replacement; never silently migrate or discard operated history.

- Owner priority (v155): deliver an automatically operating, reliable POE save before adding learning, external flight-track ingestion or optional realism refinements. Prioritize automatic taxi/gate/runway planning, verified pushback and arrival paths, end-to-end OUT/OFF/ON/IN, actual economics and save/reload; do not make manual taxi-profile programming a normal prerequisite. Never bypass physical protection or invent missing clearance to make a test pass.

- Owner v159: Hub-and-Spoke is the only supported baseline for new gameplay. Select the aircraft at the hub for a linked dated round trip; the same registration operates the return after actual on-block and turnaround. Do not select a second tail at the spoke, including when several daily rotations share that airport. Preserve already committed history and defer Point-to-Point/Chain until baseline acceptance.

## Airport validation (required for new or updated airports)
- Before any airport integration or audit, read [docs/AIRPORT_VALIDATION.md](docs/AIRPORT_VALIDATION.md). Follow its staged checklist, use existing shared systems, record actual test evidence and remaining blockers in DEVELOPMENT_BACKLOG.md and a per-airport record. MMMX is the reference fixture, not a fully approved airport. Do not mark ready solely because CI or geometric diagnostics pass. Preserve existing production/save and release-policy constraints.

- Owner clarification (2026-12-16): detailed landing-gear geometry is not a baseline milestone or airport readiness requirement. Focus on external aircraft outline (nose, fuselage, wings, tail, engines/propellers as appropriate), tug, obstacle clearance and existing protected footprint. Do not remove live protection, centerline/pavement, size, or runway rules. Optional estimated gear diagnostics are historical only.

- Owner superseding scope decision (2026-12-16): **playable functional baseline first**. For every airport, required scope is working compatible stands, directed taxiway network and size codes, automatic pushback/arrival/departure, existing POE ground protection and runway/ATC rules, actual end-to-end flight and save/reload. Detailed wheel geometry, building/obstacle/height mapping and refined external silhouettes are optional future enhancements, not airport readiness requirements. Keep existing diagnostics available, but do not spend the baseline milestone on exhaustive refinement or require all stand/model pairs before testing the first functional slice. Enable only tested supported subsets, report exclusions and preserve existing production saves. Do not waive applicable mandatory route/size restrictions or live protections.
