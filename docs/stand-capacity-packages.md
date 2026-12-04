# Airport stand capacity supplements

Each published geometry package may optionally contain a `standCapacities` array alongside `elements`. No new service, no global client-side database.

Example (illustrative, not real airport data):

```json
{"standCapacities":[{"featureId":"way/123456","code":"C","maxWingspanM":35.99,"source":"Airport operator stand list, edition/date","license":"Reuse permission documented by maintainer"}]}
```

Match physical OSM parking feature IDs within the package. A code A–F and/or a numeric limit are required. The numeric limit is enforced in addition to the code; no invented values. Maintain original source, edition and reuse permission before publishing. Do not copy data from restricted services. Missing data stays unknown; player overrides are stored in the save, not automatically published. Overlapping stands, aircraft length and taxiway clearance require separate modeling. The package validator checks schema and identity, not legal rights. Existing cached geometry remains usable; a changed central package needs refresh to acquire new supplemental data.
