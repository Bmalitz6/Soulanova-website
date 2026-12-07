# SoulGolf release requirements

## Dynamic course support (mandatory V1 acceptance)

- SoulGolf course behavior must be data-driven for every course returned by the supported STRACKA discovery service and every authorized member. Stony Ford, Monroe, and any other named course are acceptance fixtures only; never add course-name, PublicId, tee-ID, OSM-ID, locality, or member allowlists to the customer workflow.
- Resolve STRACKA PublicIds from authenticated, signed provider discovery results. Bind acquisition to the selected signed result and current member entitlement. Bind course, tee, hole, scorecard, map, cache, and Watch records to the selected provider identity at runtime.
- Derive tee and hole choices from the retrieved course-group response. Never hardcode provider IDs or assume a fixed tee count, hole count, course directory, or geographic coverage.
- FairwayMapper/OSM geometry is optional presentation data: resolve it dynamically from verified course identity, cache only under its applicable license/retention rules, and reject ambiguous identity matches. Missing geometry, thumbnails, or STRACKA fields must degrade gracefully and must not prevent use of available authenticated course functionality.
- Keep provider data, member isolation, entitlement, encryption, signed provenance, expiration, deduplication/rate limits, and Watch recipient/volatility rules. These checks must be generic and request-time; do not replace them with course-specific gates.
- Do not require developer intervention, per-course manual approval, or an application rebuild when adding a provider-supported course. Provider unavailability or an ambiguous match should produce a useful unavailable state, never fabricated identity/data.
- V1 acceptance requires the same automated, no-hardcoded-ID flow to pass for at least two unrelated previously uncached synthetic courses, followed by physical/provider-backed acceptance when authorized. Tests must exercise discovery → verified selection → acquisition decision → normalization/tee/hole binding → optional geometry → cache/display/Watch authorization interfaces.

Session 3 owns mobile/UI and native Watch integration; Session 5 owns provider acquisition, runtime, licensing and geometry services. Coordinate contract changes directly and preserve the shared canonical master handoff.
