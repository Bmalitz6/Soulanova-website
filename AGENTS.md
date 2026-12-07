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

## Authoritative source and release consolidation (2026-12-07)

- The shared repository is GitHub `Bmalitz6/Soulanova-website`; local copies and linked worktrees are not independent authorities.
- The current Development integration branch is `codex/build96-consolidated-2026-12-03` (verified at `b0a98d2b6ccb4fbe86d1b6d81888d4b78199ca18` in the GitHub remote and Vercel preview metadata). Session 3 leads integration. Session 5 backend commit `757298272e7f07a98193fae0ab648856c4b0f18d` is not yet on that branch and must be reconciled there before a Development service restart or Build 114.
- GitHub default branch is `main`; treat it as the proposed Production release branch only after Session 3 verifies Vercel's Production branch binding, branch protection, and that its commit is reconciled with the approved Development history. Do not release from a local divergent `main` ref.
- The DigitalOcean Development gateway is a hash-installed service tree, not a Git checkout. Any future deployment must carry a manifest for every installed file, identify a source commit reachable from the authoritative Development branch, take a verified rollback snapshot, and compare the running file hashes with that manifest. Never treat a manually edited host directory as canonical source.
- No branch, worktree, repository, archive, remote deployment reference, or asset is eligible for removal until all five sessions reconcile unique/uncommitted work and the owner approves one consolidated deletion inventory. Retain rollback material outside active development paths.
- Before Build 114, build/deploy scripts must reject commits not reachable from the designated Development branch; Production deploys must separately require the verified Production release branch and the existing owner release approval.
