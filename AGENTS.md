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

## Required release verification (owner instruction)

- Before uploading a version, audit every affected test and verification script (unit, mapped airport, browser/mobile, save/replay, and endurance); update changed expectations only with a documented behavioral justification. Run targeted tests and all available preflight checks before declaring a release. Use the full Pages workflow on a PR for pre-merge validation when possible. Never bypass a failed safety assertion.
- After every version push, inspect **all** relevant GitHub Actions jobs for the exact commit, including skipped steps, Pages deployment and the independent Munich endurance run. Report implementation, CI, deployment and full-day acceptance separately. Do not report a release as live until deployment succeeds. A queued or incomplete test is not a pass; document failures and fix or explicitly report blockers. The 100-ghost 20-minute safety checkpoint is an additional required deployment gate, not a substitute for the 24-hour endurance test.
