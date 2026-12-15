# Smart Taxi Planner — simulation design

Automatic mapped routing is the default. The same POE plan is used by operations and Review & test. Ordinary saved preferences remain optional. Mandatory restrictions must never be treated as preferences or silently relaxed.

## v154
Time-equivalent graph costs use existing game aircraft motion profiles. Physical path construction and live ATC/ground clearance remain authoritative. The crossing delay is a heuristic, not a measured result. No learned statistics yet.

## MMMX reference and limitations
- Historical ground movements chart MMMX-GMC-1, AIRAC 09/16, 18 Aug 2016: https://www.edgardos.com.mx/eAIP/documents/pdfs/000/005/897/original/7_AD-MMMX-2-18.pdf?1466196518
- B4969/26 (D between E/B): https://notams.online/icao/MMMX
- B4964/26 (B between 23R/D): https://www.notamify.com/notams/MMMX/9092053c-a9c5-4100-90bb-f90026ee6488

Use the historic runway restriction as a declared game baseline, not a current clearance. Current chart screenshot retrieval failed and published OSM naming does not unambiguously locate the NOTAM segments. Hold special stands requiring verified towing instead of inventing a release point. Future airport rules should identify exact way/edge and movement, aircraft applicability, date/source and verification status. Verify tug path, wing clearance, departure release, arrivals, parallel operations and runway crossing authority.

## Calibration sources
- Flightradar24 historical availability: https://fr24api.flightradar24.com/docs/endpoints/flight-positions-resolution
- OpenSky access/license: https://opensky-network.org/data/
- X-Plane taxi authoring: https://developer.x-plane.com/article/atc-taxi-route-authoring/
- X-Plane airport format: https://developer.x-plane.com/article/airport-data-apt-dat-12-00-file-format-specification/

Use licensed data only; never infer operational clearance from observed movements. Ground track map matching should reject ambiguous/off-network tracks, distinguish pushback from taxi, and use aggregated movement timing by aircraft category and segment. Store provenance/sample counts, confidence and bounded updates. Future estimated queue delay should come from POE occupancy rather than external live aircraft. No API credentials, third-party raw data or new required setup for players.

## v155 stabilization priority
Owner acceptance of the playable, automatically configured POE baseline comes first. Learned timing, external movement datasets and additional optimization are deferred. Focus on full rotations, verified aircraft movement, reliable actual IN and save/reload. See STABILIZATION.md for the targeted MMMX runway geometry audit and remaining taxi-in blocker.
