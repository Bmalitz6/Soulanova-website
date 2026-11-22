# Session 3 → Session 5: device-local scorecard proof contract

Status: **mobile proof implementation prepared; real transfer remains disabled**
Date: 2026-11-22
Session 5 resolver reviewed at commit `ccb9e5bae9eecfcbf8a01c4554fdd88b52c4017e`.

## Purpose and data boundary

The iPhone signs only the selected course, tee and hole scorecard facts read from the already-authorized, encrypted Stony Ford cache after `restoreCloud` re-verifies its signed permission, acquisition, access decision, member, installation, signer pin and expiry. JavaScript supplies only the authenticated owner UUID, fixed course id and signed issuer challenge. It cannot supply course facts. A cache miss, unknown scorecard unit, missing STRACKA value, stale access, wrong pairing, invalid challenge or unsupported identity fails closed. This path has no provider-request code and does not change the cache or persist a proof. The proof is an ephemeral request value; neither the issuer nor resolver may store its licensed facts.

The feature is compiled/exposed only for `SOULGOLF_OWNER_FIELD_TEST` on the Development owner configuration. It is not an authorization to enable real Watch transfer, build/install, deploy, or change Production.

## Challenge issued to the phone

The authenticated Development issuer returns a signed envelope:

```ts
type SignedChallenge = {
  algorithm: 'ECDSA-SHA256';
  payloadBase64: string;       // canonical Base64 of exact signed UTF-8 JSON bytes
  signatureBase64: string;    // canonical Base64, DER-encoded ECDSA signature
}
```

The challenge payload uses `soulgolf.device-local-scorecard-proof-challenge.v1` and has exactly these fields:

```ts
type ChallengeV1 = {
  schemaVersion: 'soulgolf.device-local-scorecard-proof-challenge.v1';
  challengeId: string;        // 16–120 [A-Za-z0-9_-] characters; one-use
  nonceBase64: string;        // canonical Base64 for 32 random bytes
  memberScope: string;
  phoneInstallationScope: string;
  phoneCertificateSHA256: string; // enrolled certificate DER SHA-256
  watchInstallationScope: string;
  pairingBindingSHA256: string;
  roundId: string;
  publicId: '2XS4FGGP';
  courseId: string | number;  // exact selected cached course id
  teeId: string | number;     // exact selected cached tee id
  holeId: string | number;    // exact selected cached hole id
  sourceNormalizedSHA256: string;
  sourceAccessValidUntil: number; // epoch ms, exact verified access decision
  issuedAt: number;           // epoch ms
  expiresAt: number;          // issuedAt + at most 60,000 ms
}
```

The payload must be signed by the existing Development CA key whose public certificate is already trusted through the enrolled device profile. The phone verifies the signature with that pinned CA certificate and checks every identity, selection, source-hash, access-expiry and freshness field against native cache/pair state. The issuer must bind the challenge to the authenticated member, enrolled phone certificate/install, currently paired Watch, round and exact selection. Keep only challenge metadata/nonce for one-time-use enforcement; do not retain scorecard facts.

## Phone-signed proof

The phone responds with the same envelope shape. `payloadBase64` is canonical Base64 of UTF-8 JSON emitted using sorted keys and no whitespace (`canonicalization: 'sorted-keys-utf8-v1'`). The signature is ECDSA-SHA256 over the **exact decoded payload bytes**, using the existing enrolled Secure Enclave P-256 identity. The certificate DER SHA-256 must match the challenge and enrolled profile. Do not parse and reserialize before signature verification.

The payload has exactly these fields (nested objects also have exact keys):

```ts
type DeviceLocalScorecardProofV1 = {
  schemaVersion: 'soulgolf.device-local-scorecard-proof.v1';
  canonicalization: 'sorted-keys-utf8-v1';
  purpose: 'soulgolf.scorecard-watch.v2.device-local-proof';
  challengeId: string;
  challengeNonceSHA256: string;
  challengePayloadSHA256: string;
  challengeIssuedAt: number;
  challengeExpiresAt: number;
  issuedAt: number;
  expiresAt: number;          // min(challenge, source acquisition, access authorization)
  memberScope: string;
  phoneInstallationScope: string;
  phoneCertificateSHA256: string;
  phonePublicKeyX963SHA256: string;
  watchInstallationScope: string;
  pairingBindingSHA256: string;
  roundId: string;
  publicId: '2XS4FGGP';
  sourceNormalizedSHA256: string;
  sourcePermissionSHA256: string;
  sourceAcquisitionSHA256: string;
  sourceFetchedAt: number;
  sourceExpiresAt: number;
  sourceAccessValidUntil: number;
  course: { id: string | number; name: string };
  tee: { id: string | number; name: string };
  hole: {
    id: string | number;
    number: number;           // 1–18
    par: number;              // 3–6
    scorecardDistance: number;// >0 and <=1000
    distanceUnit: 'yd' | 'm';
  };
  allowedFields: readonly [
    'course.id','course.name','tee.id','tee.name','hole.id',
    'hole.number','hole.par','hole.scorecardDistance','hole.distanceUnit'
  ];
  deviceLocalSource: true;
  watchPersistence: false;
  serverPersistence: false;
  providerRequests: 0;
  paidRequestsAuthorized: 0;
}
```

`sourcePermissionSHA256` and `sourceAcquisitionSHA256` are SHA-256 of the exact decoded signed payload bytes (not the Base64 text). `sourceNormalizedSHA256` must equal the verified acquisition and cache record hash. Do not add geometry, GPS, credentials, raw provider responses, cache bytes, or additional fields under v1.

## Required Session 5 resolver/verifier behavior

The current resolver calls `verifyDeviceLocalScorecardProof` without all bindings needed to independently compare the proof. Extend its verifier context (and issuer challenge creation) with the trusted values below before accepting the result:

- `challengeId`, nonce and exact signed challenge payload/hash; enforce one-use/atomic consumption.
- `phoneInstallationScope`, enrolled certificate DER/hash and X9.63 key hash.
- `watchInstallationScope`, `pairingBindingSHA256`, `roundId`, current selected course/tee/hole ids and active pair state.
- `sourcePermissionSHA256`, `sourceAcquisitionSHA256`, `sourceNormalizedSHA256`, `sourceFetchedAt`, `sourceExpiresAt`, and verified `sourceAccessValidUntil`.
- Current time, maximum challenge age and maximum proof age.

Verifier steps: check exact envelope keys and canonical Base64; parse the enrolled phone certificate; require a P-256 key and verify ECDSA-SHA256 over the exact payload bytes; strict-parse and validate exact v1 fields/types/ranges; compare every challenge, identity, selection and source field with the trusted callback context; confirm `issuedAt` is within the challenge window and `expiresAt` equals the minimum trusted expiry; reject revoked, stale, replayed, wrong-account, wrong-device, wrong-Watch, wrong-round, wrong-course, wrong-tee, wrong-hole or mismatched source hash. Return a scorecard object compatible with the current resolver's checks: `courseId === publicId`, `tee.id === selected teeId`, and `hole.id === selected holeId`.

The challenge's one-time record may contain nonce/id and binding hashes/expiry only. Consume atomically before issuing the ephemeral signed Watch permission. Do not persist the proof, selected scorecard values, or Watch message. The resulting Watch message remains reachable-only `WCSession.sendMessage`, volatile on Watch, and expires no later than source/access/pair authorization. Real transfer stays feature-disabled until Session 5 completes and separately authorizes the issuer side.

## Validation boundary

The Session 3 harness uses synthetic EC keys, synthetic identities and synthetic cache facts. It validates cryptographic behavior and fail-closed input handling only; it does not prove a real iPhone identity, real cache availability, hosted issuer behavior, licensing permission, or real Watch delivery. No Build, install, deployment, provider request, or credit use is part of this change.
