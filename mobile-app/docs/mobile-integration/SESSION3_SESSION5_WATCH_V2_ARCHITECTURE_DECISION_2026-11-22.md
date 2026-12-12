# Session 3 / Session 5 — licensed Watch V2 architecture decision

Date: 2026-11-22  
Session 3 source reviewed at `478115873503ea315cb8aca891cd6dff9d2fd6a3`; Session 5 source reviewed read-only at `ccb9e5bae9eecfcbf8a01c4554fdd88b52c4017e`.

## Decision

**Keep the existing issuer-mediated `soulgolf.scorecard-watch.v2` design. Do not add a direct phone-to-Watch licensed-data path.** In this implementation, the one-use challenge is required as the freshness/replay input to the Session 5 proof verifier; Session 5 must then issue the CA-signed recipient-bound permission that the existing Watch receiver trusts. A direct phone signature alone cannot pass that receiver and would bypass the current server-side entitlement, pairing, and issuer decision. A fully local Watch-challenge alternative is theoretically possible, but it is a different trust architecture and is not authorized by the current receiver contract or provider permission record.

This does not claim that a server challenge is a cryptographic necessity for every conceivable design. It is a required dependency of the selected, already implemented V2 contract. Replacing it would require a separately reviewed receiver trust model and explicit wearable licensing permission; neither is present.

## Evidence in the current code/contracts

- `SoulGolfDeviceCacheAccess.createDeviceLocalScorecardProof` reads the authorized encrypted cache, verifies source/access/pair/member bindings, and signs selected facts using the enrolled Secure Enclave identity. It requires a signed challenge and keeps a local in-memory replay set. The proof API is not itself a Watch transport or issuer.
- `SoulGolfPairedWatch.current()` supplies a recent locally observed Watch installation, pairing challenge hash, and round/course/hole context. This is a phone-side observation; the current server resolver still requires its own trusted `loadPairedWatchBinding` result.
- `licensedWatchScorecardV2.ts` sends only a Session 5 signed permission. `SoulWalkWatchConnectivityModule.verifyLicensedScorecardV2` accepts a permission signed by the pinned Development CA and checks recipient/round/selection/expiry before reachable-only `WCSession.sendMessage`. It does not accept the phone's Secure Enclave proof as a permission.
- Session 5's checkout is at HEAD `ccb9e5bae9eecfcbf8a01c4554fdd88b52c4017e` with uncommitted scorecard V2 changes. In the current worktree, `scorecard-watch-v2-source-resolver.mjs` obtains `scorecardProof` from `loadPhoneBinding`; its verifier call omits the required `context`, challenge, and `consumeChallenge` callback. The dirty verifier implementation requires those values and therefore fails closed when called by that resolver. This both conflicts with the no-proof-persistence rule and is an unresolved integration defect, not merely a missing callback deployment.
- Session 5's current issuer handler accepts `publicId`, signed cache permission/acquisition/access, then resolves and signs a permission. There is no scorecard-proof challenge endpoint/operation in this handler. `loadPhoneBinding`/`loadPairedWatchBinding` are resolver injection interfaces; this review did not verify backing Development tables or implementations that persist and validate trusted pairing/round state. The scorecard issuer helper and resolver changes are in Session 5's separate checkout; they were inspected read-only and not changed.
- `SESSION5_WATCH_LICENSE_PERMISSION_AND_ISSUER_PLAN_2026-11-22.md` records that wearable transfer is only a reasonable interpretation of Normal Use, not explicit wearable-specific permission, and keeps real transfer/issuer activation disabled pending written provider clarification and review.

## Selected flow and ownership boundaries

1. **Session 5 — trust and licensing owner:** provide the opt-in authenticated challenge/issuer path on the existing mTLS listener. Challenge must be signed by the Development CA and bound to authenticated member, enrolled phone install/certificate, trusted paired-Watch installation and pair-generation hash, active round, selected course/tee/hole, verified source permission/acquisition/normalized hashes, and source/access deadlines. Store only challenge ID, nonce hash, binding hashes, expiry, and one-use state. Consume atomically before signing the response; never persist proof or scorecard facts. Recheck current entitlement, pair, revocation and access/source state before signing. Keep default off.
2. **Session 3 — mobile owner:** obtain and verify that challenge; create the existing Secure-Enclave-signed proof only from the revalidated authorized cache; pass challenge plus proof ephemerally to Session 5; validate the returned CA-signed permission; send it only through the existing reachable `WCSession.sendMessage` adapter. Watch data stays volatile and is cleared on expiry, account/pair/course invalidation, and authorization loss.
3. **Session 4 — entitlement source owner:** expose the current authoritative entitlement/revision and revocation state required by Session 5; no client-supplied entitlement may authorize a transfer.
4. **Owner/provider gate:** obtain written confirmation that the exact same-member paired-Watch scorecard tuple may be displayed ephemerally, with no Watch/server persistence or additional provider request. Separately approve Development issuer activation after review. Until both gates pass, the real-data feature remains disabled.

## Required Session 5 records and atomicity

- A trusted device enrollment binding already associates member UUID, phone installation, enrolled certificate/key digest, device status, and source permission. Revalidate it at challenge and issuance time.
- A trusted paired-Watch binding is needed server-side: member, phone installation, Watch installation scope, pair-generation/binding digest, verified/revoked state, and validity. Do not create this from a client-supplied Watch ID alone. It must be established from the authenticated phone's current native WCSession pairing evidence through a reviewed enrollment/update path, and invalidated on unpair, account change, or replacement.
- An active round/selection binding is needed: member, phone install, Watch pair generation, stable round ID, monotonic sequence, course/tee/hole selection, and expiry. The server must compare the submitted proof to this trusted binding, not trust the phone request's IDs.
- One-use challenge storage must have a unique challenge ID and atomic compare-and-set consumption (e.g. update `consumed_at` only when null and unexpired, and require exactly one row). Retain only nonce/challenge digest, identity/source binding hashes, issued/expiry timestamps, and consumption state. Define TTL cleanup. A replay or concurrent second consume must deny.
- The proof is an ephemeral request body only. The server may process it in memory, but must not persist or log its payload or scorecard values. The signed Watch permission is returned no-store and not persisted. The Watch accepts it only in volatile memory.

## Acceptance gates

1. Written wearable permission and owner approval of exact ephemeral fields/retention.
2. Session 5 commits the challenge issue + atomic consume + proof-verifier integration, passes synthetic adversarial tests, and exposes a default-off Development route on the existing mTLS service. Proof must be request-scoped, not read from persistent phone binding.
3. Session 4 confirms entitlement/revocation contract and two-account isolation expectations.
4. Session 3 runs cross-repository synthetic tests for valid path, invalid signature/tampering, nonce replay/concurrent consume, wrong member/phone/Watch/pair/round/course/tee/hole, source digest/access mismatch, expiry/revocation/account switch, disconnected Watch, volatile clearing, and preservation of existing synthetic protocol.
5. After separate Development activation approval only: one physical paired-device test, with reachable-only transfer and no provider call. Build/install requires its own existing release gates; this architecture decision does not authorize it.

## Current status

**NO-GO for real licensed Watch transfer.** The chosen design is implementable without storing licensed scorecard facts, but its proof challenge/issuer wiring, trusted server-side pairing/active-round records, atomic nonce consumption, written wearable permission, and Development activation are not confirmed complete. Existing phone proof code and synthetic Watch tests do not satisfy those gates. No code, cache, account, provider, backend, or device state was changed in this reconciliation.
