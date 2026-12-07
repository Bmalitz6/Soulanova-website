# Dynamic SoulGolf V1 course contract

This is the generic interface for any STRACKA-supported course. Stony Ford and Monroe are fixtures only; no course-specific identity is part of the protocol.

## Discovery and acquisition

1. The authenticated iPhone sends course name and available locality to `POST /v2/course-discovery` with its Soulanova bearer token. It does not send a PublicId as authority.
2. The backend checks the member entitlement, runs the protected STRACKA zero-credit group search, and signs a five-minute discovery receipt binding the member, normalized query, provider response digest, candidates, and any unambiguous exact name/locality suggestion.
3. The member selects a returned candidate. The phone sends `{ publicId, requestId, discoveryReceipt }` to `POST /v2/course-once`. The server verifies receipt signature, member, expiry, and candidate membership, then resolves current signed acquisition/source authorization, dispatches one provider detail request, and returns the provider response transiently with signed permission/delivery metadata. The caller normalizes course/tee/hole IDs from that response; no IDs are compiled into the app.
4. Missing/ambiguous discovery, unavailable provider fields, or unavailable source data must be a per-course recoverable response. They must never substitute a different provider ID or block other available member/course functions. Existing idempotency/rate limits, current membership, signed provenance, source expiry and licensing rules stay enforced.

## Optional FairwayMapper geometry

For a newly discovered course, the iPhone calls `POST /session5/fairwaymapper/course-geometry` with `{ courseId, discoveryReceipt }`, where `courseId` is the selected provider PublicId. The receipt is the same short-lived member-bound receipt used for acquisition. The backend verifies it against the Development signing certificate and authenticated member; it ignores/does not accept client-supplied OSM ID, course name, coordinates, or locality as identity evidence.

The backend searches OSM/FairwayMapper using the signed candidate name and locality. It accepts only one exact named golf-course object whose available locality tags match the signed candidate. It then retrieves and validates the geometry, retains ODbL attribution/license/source digest, and caches by verified OSM identity with fixed source expiry. Missing or ambiguous OSM mapping returns an unavailable result; STRACKA scorecard/yardage acquisition remains independent. The historical static directory is only a legacy browse/export optimization and is not required for signed dynamic geometry.

## Current implementation boundary

- Source commits `a61e66e4` and `d2e4a35` provide signed provider discovery and Development search runtime composition.
- The current uncommitted geometry change adds receipt-bound dynamic OSM resolution and is covered by synthetic multi-course tests; it has not been deployed.
- The acquisition handler accepts arbitrary selected IDs only when its runtime supplies a valid signed policy and source-permission resolver. The live gateway source/configuration has not yet been reconciled to the current Build 113 client or verified to provide that generic policy resolver. Therefore this source contract is not a claim of operational live acquisition.
- The current Session 3 source mirror still contains `reviewedDirectoryBinding` static selection gating, and the mobile V2 sender does not yet call discovery for arbitrary uncached directory items. Session 3 owns that correction.
- No real course data, STRACKA detail requests, FairwayMapper requests, provider credits, deployment, device change, or Production change occurred in this work.

## Acceptance

Use at least two unrelated previously uncached synthetic courses to exercise discovery → signed candidate choice → receipt-bound authorization decision → generic normalization/tee/hole binding. Exercise two distinct OSM identities with no directory entries through signed receipt → unique OSM resolution → geometry response/cache, plus ambiguous, wrong-member, expired-receipt, wrong-locality and unavailable-source denials. Then verify the same normal member flow with multiple previously uncached provider-backed courses when physical Development acceptance is authorized. No course-specific code, per-course build, or manual developer identity list is acceptable.
