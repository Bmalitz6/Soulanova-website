# SoulGolf dynamic STRACKA PublicId discovery (Development V2)

## Purpose

Remove the hard-coded two-entry `reviewedDirectoryBinding` requirement for courses that are not yet cached. Session 3's normal course selection obtains an identity from the authenticated STRACKA course-search API, then carries the signed result into the existing encrypted-cache/acquisition flow. This contract is directory-wide; it has no Monroe-specific case.

STRACKA documents `POST /courses/searchCourseGroups` as **0 credits**, returning course groups and `publicId` but no scorecard/GPS. The later detail call hydrates course data. The server adapter must use only this search endpoint for discovery and must not fetch detail/GPS during search. See [Golf Intelligence Search course groups](https://golfintelligence.com/docs/search-course-groups/).

## 1. Search route

`POST /v2/course-discovery` on the authenticated Development gateway.

Headers: `Authorization: Bearer <Supabase access token>`, `Content-Type: application/json`.

Request JSON (no client-supplied `publicId`):

```json
{
  "name": "Monroe Country Club",
  "city": "Monroe",
  "regionCode": "NY",
  "countryCode": "US",
  "postalCode": "10950"
}
```

`gpsCoordinate:{latitude,longitude}` is optional when supplied by the normal nearby-course selection. The server checks the authenticated member and current membership before calling STRACKA. It sends one bounded search with `keywords=name`, `rows=25`, `offset=0`, `countryCode`, optional `regionCode`/GPS, and `includeUSGACourseIds=false`. No automatic pagination/retry. Provider credentials stay server-side.

Successful response:

```json
{
  "schemaVersion": "soulgolf.member-course-discovery.v2",
  "candidates": [{"publicId":"<provider-result>","name":"<provider-result>","city":"<provider-result>","regionCode":"NY","countryCode":"US","postalCode":"<provider-result>"}],
  "suggestedPublicId": "<id-or-null>",
  "discoveryReceipt": {"algorithm":"ECDSA-SHA256","payloadBase64":"…","signatureBase64":"…"},
  "expiresAt": 1800000000000,
  "providerCredits": 0,
  "providerRequests": 1,
  "paidRequestsAuthorized": 0
}
```

Only the allowlisted identity fields are returned. Provider response bytes and any course rows, scorecards, hole coordinates, geometry, or credentials are never returned or written to server storage. `suggestedPublicId` is set only for a unique exact normalized name + city + region + country match (and exact postal code if the query supplied one). Otherwise Session 3 displays the sanitized provider candidates as a normal selection and submits the member-selected candidate. The server never guesses or rewrites a PublicId.

The signed receipt schema is `soulgolf.member-course-discovery.v2`; it binds the Supabase member UUID, canonical query and SHA-256, SHA-256 of the actual provider search response, sanitized candidate list, optional unique suggestion, and a maximum five-minute lifetime bounded by entitlement. The runtime verifies its newly signed output using the same pinned Development CA before returning it.

## 2. Acquisition binding

After selection, the existing authenticated route is called as:

`POST /v2/course-once`

```json
{
  "publicId": "<selected-provider-result>",
  "requestId": "<uuid>",
  "discoveryReceipt": {"algorithm":"ECDSA-SHA256","payloadBase64":"…","signatureBase64":"…"}
}
```

Before source-policy resolution or provider dispatch, Session 5 verifies the receipt signature, member UUID, expiry, schema and that the selected PublicId occurs exactly once in the signed candidate list. The policy resolver now receives `{memberId, entitlementRevision, discoveryReceipt, discoveryReceiptEnvelope, now}`; it can issue a normal request-scoped signed acquisition policy for any authenticated provider result without a static per-course allowlist. Missing or invalid receipt for a newly discovered course fails closed. Existing signed acquisition/source permission checks, membership, atomic one-shot dispatch, duplicate protection, no retry, maximum three credits, no server course-row persistence and `watchTransfer:false` remain in force.

Only after a confirmed cache miss/invalid expiry and member course selection does the paid detail call occur. Search itself authorizes no paid request.

## 3. Mobile integration for Session 3

1. Replace `reviewedDirectoryBinding(course)` as the prerequisite for an uncached directory course with `/v2/course-discovery` using the selected row's name/locality/region/country and optional user location.
2. Use `suggestedPublicId` only when non-null. Otherwise show the returned course choices; the selected `publicId` must be one of those candidates.
3. Keep the returned `discoveryReceipt` in the in-flight selection and pass it unchanged to `/v2/course-once`.
4. Key cache lookup and course identity validation using the returned STRACKA PublicId. Keep the cache member-bound and preserve source hash, original fetch and expiry.
5. If the receipt expires before acquisition, run a fresh zero-credit search and repeat identity selection. Never retry a consumed paid request.
6. After normal phone cache validation, keep the separate authorized direct iPhone-to-paired-Watch V2 path. Do not send course rows through backend search or persist licensed course data on the Watch.

## 4. Runtime composition

`developer/session5/member-course-discovery-v2.mjs` exports the handler and receipt verifier. The Development `prepareMemberCourseDiscoveryV2` startup adapter must provide the existing JWT verifier, authoritative entitlement resolver, protected STRACKA server adapter scoped to the one zero-credit search endpoint, atomic member rate reservation, and Development CA signer/pin. It is mounted as a separate telemetry-wrapped route. If these protected adapters are not configured, only this route fails closed with 503; no alternate provider path is used.

The `prepareMemberCourseAcquisitionV2` policy resolver must consume the verified discovery context and produce the ordinary signed course/source policy using the existing trusted signing infrastructure and standing Development provider authorization. It must reject a PublicId without a verified discovery receipt unless an existing signed, trusted cache permission already binds that exact identity.

## 5. Verification performed in Session 5

Synthetic tests cover a unique Monroe-shaped match, ambiguous candidates, wrong locality/region, malformed/client-forged identities, invalid authentication/membership, atomic search throttling, wrong endpoint/nonzero adapter charge, signer mismatch, tampering/expiry/member mismatch, and receipt-bound dynamic acquisition. No provider request or credit was used.
