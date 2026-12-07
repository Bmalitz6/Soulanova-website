# Dynamic SoulGolf V1 course contract

This is the generic interface for any STRACKA-supported course. Stony Ford and Monroe are fixtures only; no course-specific identity is part of the protocol.

## Discovery and acquisition

1. The authenticated iPhone sends course name and available locality to `POST /v2/course-discovery` with its Soulanova bearer token. It does not send a PublicId as authority.
2. The backend checks the member entitlement, runs the protected STRACKA zero-credit group search, and signs a five-minute discovery receipt binding the member, normalized query, provider response digest, candidates, and any unambiguous exact name/locality suggestion.
3. The member selects a returned candidate. The phone sends `{ publicId, requestId, discoveryReceipt }` to `POST /v2/course-once`. The server verifies the signed receipt, member, expiry, and candidate membership before it reads provider credentials. It makes one current provider token exchange and one detail request, requires the detail response to echo the same PublicId, and returns the provider response transiently with a TLS-leaf-signed one-year source receipt. That receipt binds the member, selected PublicId, source and discovery digests, the provider-returned candidate's normalized name/locality, acquisition time, and original expiry. The client normalizes tee/hole/scorecard rows; no IDs or course records are compiled into the app or persisted on the backend.
4. Missing/ambiguous discovery, unavailable provider fields, or unavailable source data must be a per-course recoverable response. They must never substitute a different provider ID or block other available member/course functions. Existing idempotency/rate limits, current membership, signed provenance, source expiry and licensing rules stay enforced.

## Optional FairwayMapper geometry

For a newly discovered course, the iPhone calls `POST /session5/fairwaymapper/course-geometry` with `{ courseId, discoveryReceipt }`, where `courseId` is the selected provider PublicId. The receipt is the same short-lived member-bound receipt used for acquisition. The backend verifies it against the Development signing certificate and authenticated member; it ignores/does not accept client-supplied OSM ID, course name, coordinates, or locality as identity evidence.

The backend searches OSM/FairwayMapper using the signed candidate name and locality. It accepts only one exact named golf-course object whose available locality tags match the signed candidate. It then retrieves and validates the geometry, retains ODbL attribution/license/source digest, and caches by verified OSM identity with fixed source expiry. Missing or ambiguous OSM mapping returns an unavailable result; STRACKA scorecard/yardage acquisition remains independent. The historical static directory is only a legacy browse/export optimization and is not required for signed dynamic geometry.

## Current implementation boundary

- Source commits `a61e66e4` and `d2e4a35` provide signed provider discovery and Development search runtime composition. Commit `905de368` adds receipt-bound dynamic OSM resolution. The follow-up runtime composition mounts generic V2 discovery/acquisition by default, verifies receipt-bound PublicIds, uses request-time provider token acceptance, enforces member/course idempotency, and signs the transient source receipt; it does not load per-course policy files.
- The Development host was inspected through the existing strict SSH identity: gateway service is active and health returns 200, but its live route list omits `/v2/course-discovery`. The latest source/runtime deployment is therefore still outstanding.
- Session 3's mobile source still contains a `reviewedDirectoryBinding` gate and must forward the signed discovery receipt for uncached courses. Build 113 is not evidence of this mobile integration.
- Real provider-backed acceptance across two uncached courses requires Session 3's receipt-aware client path and authenticated member requests. No course-specific code, PublicId, tee, or OSM allowlist is part of the new generic route contract.
- No real course data or FairwayMapper geometry was requested in the synthetic source tests. See the canonical handoff for the latest deployment and acceptance status.

## Acceptance

Use at least two unrelated previously uncached synthetic courses to exercise discovery → signed candidate choice → receipt-bound authorization decision → generic normalization/tee/hole binding. Exercise two distinct OSM identities with no directory entries through signed receipt → unique OSM resolution → geometry response/cache, plus ambiguous, wrong-member, expired-receipt, wrong-locality and unavailable-source denials. Then verify the same normal member flow with multiple previously uncached provider-backed courses when physical Development acceptance is authorized. No course-specific code, per-course build, or manual developer identity list is acceptable.
