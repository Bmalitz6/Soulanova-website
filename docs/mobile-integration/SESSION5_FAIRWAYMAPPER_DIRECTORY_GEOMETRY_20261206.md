# Session 5 — FairwayMapper directory geometry integration (2026-12-06)

## Development deployment

- Added authenticated, on-demand `POST /session5/fairwaymapper/course-geometry` for the existing 384-course OSM directory. Request remains `{ "courseId": "...", "osmRef": { "type": "way|relation|node", "id": 123 } }`; the server resolves that OSM identity against the pinned directory and constructs its own query.
- Kept `POST /session5/fairwaymapper/hole-one` compatible with the old request/response schema. Both endpoints use the same source validation, persistent cache, request coalescing and rate limits.
- Added `GET /session5/fairwaymapper/open-data` for ODbL directory/cache content, providing an attribution/share-alike path without publishing credentials or member-specific data.
- Deployed to the existing Development gateway only. Health HTTP 200, service active; directory count 384 and SHA-256 `284e9a0b984411b91ed4a95a036de3fc8c89349e45ada84ccde2a9133e9344a3`; both POST routes returned 401 without authentication; open-data returned HTTP 200; private cache directory mode 0700. Existing STRACKA `providerCallsEnabled` remained false. No STRACKA or FairwayMapper upstream request occurred during this deployment.
- Gateway SHA-256 `869777140a0826ae14378d3722fa51eda43b3ae1005688ee35ceb69a02102590`; module SHA-256 `0a13e995b9db89292eb814d7b1557a86d2e52706f93efcbb7c166290f7170800`; directory SHA-256 above.
- Protected rollback snapshot: `/var/backups/soulgolf-dev-fairwaymapper/20261206T032342Z-directory-geometry-v3`.

## Geometry and thumbnail contract

The V2 response carries the bound course identity/name; directory provenance; OSM source URL, response hash, OSM timestamp, fetch time, fixed expiry, ODbL license and attribution; normalized `features[]`; explicitly numbered `holes[]`; and `thumbnail:{scope,holeNumber,holeOneMapping,features[]}`. `scope` is `hole-one` only when one unique explicitly tagged Hole 1 exists; otherwise it is `course-overview` if usable geometry exists. Mapping status is `unique`, `ambiguous`, or `not-mapped`. Hole numbers are accepted only from explicit source tags (`ref`, `golf:hole`, `hole_number`, or `hole:number`); there is no assignment by proximity, sequence, or placeholder.

Normalized OSM geometry is cached in the protected Development cache for 30 days from original fetch. Reads do not extend expiry. Cache is capped at 512 entries/512 KiB each and served through the ODbL open-data endpoint. Same-identity concurrent fetches coalesce. One short jittered retry is used only for transient network/5xx failures; 429 is not retried and its reset is honored. Application dispatch is capped at 50/minute and 20,000/month, with FairwayMapper's account-tier limit still authoritative. The purchased Mapper tier's published limit is 60/minute and 20,000 Overpass requests/month: [FairwayMapper API plans](https://www.fairwaymapper.com/api-access/). OSM attribution and ODbL obligations are retained: [OpenStreetMap copyright and license](https://www.openstreetmap.org/copyright).

## Missing-hole investigation

Prior single-query live results recorded in `SESSION5_FAIRWAYMAPPER_CREDENTIAL_RECOVERY_20261206.md` showed Scotts Corners (way 715532219) and Winding Creek (way 133756464) did not have a uniquely tagged explicit Hole 1; they returned `404 HOLE_ONE_NOT_MAPPED`. Earlier Stony Ford and Otterkill snapshots carried explicit refs 1–18, while more recent source responses contained hazard geometry without tagged hole records. This is source association coverage, not a safe basis to invent hole mapping. The new endpoint will serve a geometry-backed course overview when current source geometry exists, expose the exact explicit mapping state, and retain fallback when no usable geometry exists. No fresh provider query was made in this task, so current per-course geometry coverage was not re-measured.

## Session 3 integration

Session 3 was notified of the new endpoint, response contract, generic overview requirement and hashes. The mobile thumbnail adapter currently requires explicit Hole 1; Session 3 is adding the generic course-overview renderer. Until that lands, backend overview geometry is available but the mobile card may continue to use its existing fallback for unmapped Hole 1.

## Validation and scope

`node --check` passed for the geometry module and gateway; `git diff --check` passed. Deployment postflight verified health, route dispatch/authentication boundary, open-data count/schema, private cache mode, and unchanged STRACKA switch. No upstream fetch, Production change, Watch route activation, credential change or data reset occurred. Physical card rendering awaits Session 3's client integration.
