# SESSION 3 — Development course acquisition and encrypted cache transaction

**Updated:** 2026-11-30
**Status:** Mobile implementation and synthetic verification complete; real Development acquisition is gated and unverified. Summary appended to canonical handoff under the shared lock.
**Source worktree:** `/private/tmp/Soulanova-Build69-Source-c32630e`
**Branch:** `codex/build76-snapshot-pairing-separation-2026-11-30`
**Implementation commit:** `6d1d891342e966f08133513a60ad21d17e81a9a3`

## Result

Integrated the existing Session 4 metadata-only cache-binding CAS contract and Session 5 direct cache-access contract into the existing mobile acquisition flow. Synthetic tests exercise the client transaction; a native Swift harness independently exercises encrypted staging, candidate readback, signed V2 activation and preservation of the currently active cache. No STRACKA request, provider charge, listener startup, backend deployment, route activation, Production change, archive or device installation occurred.

The source is suitable for a **Build 78 review candidate**, but real owner-field acquisition is **not ready for physical acceptance** until the external signer, permission, server deployment/schema and listener gates below are satisfied. Tests do not establish physical or hosted-service behavior.

## Integrated transaction

1. The owner-field Development Release uses the exact project `rhkaerduobytsmezllpe`, authenticated current member, foreground/owner checks, and a separate `SOULGOLF_OWNER_FIELD_CACHE_REPLACEMENT=enabled` opt-in. Production and default builds remain closed.
2. Before a course-detail provider request, native code obtains Session 5's CA-signed, member/device/course-bound permission through the authenticated mTLS `/session5/course-cache-access` route. The permission is checked for signer, owner/member/install/course, policy hash, source, request window, retention, and no server/backup/AI persistence. Provider request allowance remains zero in the metadata route.
3. Complete-course acquisition uses the existing `/session5/course-detail-once` route. The full response remains on-device, is normalized by the existing reviewed course normalizer, and is not sent to Supabase.
4. Native code verifies the signed permission, signed acquisition and signed access envelope against pinned keys and exact identity/source/expiry/policy bindings. It requires a prior active signed V2 binding and a strictly newer source sequence.
5. The replacement is AES-GCM encrypted into a separate candidate file and read back/decrypted in full; the candidate digest and exact metadata are checked. A Keychain-backed transaction journal holds only signed envelopes, fixed-size metadata, stage identity and proof state; course rows/geometry are not put in the journal. The prior active cache is left untouched.
6. The client sends Session 4's exact `binding-update-challenge` request with signed envelopes and the exact five-field `candidateReadback`. It signs the challenge with the existing enrolled Secure Enclave identity and sends the metadata-only `binding-update-commit`. No course payload or normalized rows are sent to the CAS endpoint.
7. The commit response must match expected revision + 1, source hashes, normalized hash, fetch/expiry and sequence, and assert `providerRequests=0` and `coursePayloadReturned=false`. The client then obtains signed V2 readback and compares all revision/hash/sequence fields before native activation.
8. Only after the matching signed readback is activation atomic. Pre-CAS failures discard only the staged candidate. Once commit is attempted, an ambiguous response retains the encrypted candidate and journal for idempotent forward recovery; it never rolls server metadata backward or discards the candidate. Recovery uses the same idempotency/challenge proof path and does not reacquire provider data.

## Synthetic verification

- Mobile full suite: **1,152/1,152 passed**, run serially (`node --test --test-concurrency=1 tests/*.test.mjs`). Serial execution avoids a native snapshot test's 20-second child-process timeout observed when multiple Swift-compiler tests run concurrently; the same snapshot test passes alone and in the serial full suite.
- Focused transaction, acquisition/normalization, native proof, feature-gate, pin and premium navigation tests: **68/68 passed**.
- Native Swift encrypted-cache harness: passed in both owner-field Development and commercial Release configurations. It covers signed synthetic cache open, staging into separate encrypted storage, full candidate readback, preservation/discard of the prior cache, V2 metadata verification and activation, reopening after activation, 18-hole snapshot validation, member/device/signature/expiry/schema rejection, and replacement with updated acquisition metadata even when normalized data hash is unchanged.
- Session 4 source tests: **35/35 passed** (CAS schema/handler, exact candidate metadata, signature/device proof, replay, idempotent/concurrent challenge, stale sequence, lost commit response and no-payload constraints).
- Session 5 source tests: **2/2 passed** (cache-access-only opt-in and route isolation; no listener started).
- TypeScript: `npx tsc --noEmit` passed.
- Expo lint passed with one pre-existing warning at `tests/individualHoleScoring.test.mjs:92` (`selected` unused).
- Swift parser checks passed for cache, access and bridge implementation. `git diff --check` passed.
- Synthetic JS integration asserts normalized Stony Ford test data contains 18 holes for each of two tee cards, canonical numbering 1–18 and matching hole IDs; CAS sends only metadata; signed V2 readback gates activation. Native cache harness exercises the actual Swift persistence and signature verification with synthetic keys/fixtures. These are separate complementary synthetic layers, not a live server/device E2E test.

## External gates and limits

- Session 4 CAS implementation is source-tested, but the latest canonical receipt states its migration and route are not deployed/applied. No live CAS request was sent. Hosted Development schema/RPC and route availability remain unverified.
- Session 5 listener implementation is source-tested but listener remains stopped/default-off. No listener request was made. The source's signer trust artifact must match the enrolled device and configured pin.
- The previously cached Stony Ford permission is expired. No new permission was issued. A fresh exact-policy, current member/install-bound signed permission and compatible signed acquisition/access envelopes are required before provider dispatch. No evidence was fabricated or refreshed.
- Existing native replacement requires an already active signed V2 cache binding/revision. A first-time binding requires an explicitly implemented and reviewed initial-registration path; this transaction does not invent one.
- Approved owner-field build configuration currently allows the replacement flow only when the separate explicit opt-in is enabled. This session did not create a signed archive or verify the setting in an archived Hermes bundle.
- The synthetic acquisition test mocks the provider response and hosted CAS/V2 response, and asserts zero provider calls. It does not make an STRACKA call, invoke either live Session 5 listener route, apply a database migration, prove hosted CAS/V2 readback, consume provider credits, or confirm physical iPhone cache activation.

## Build 78 disposition

**Implementation/test readiness: PASS for source review.  Physical/hosted acquisition readiness: NO-GO pending external gates.  Archive: NOT CREATED.**

Required before considering Build 78 for owner approval:

1. Session 4 must complete its Development CAS deployment/migration and provide verified postflight evidence for challenge/commit, metadata-only behavior and signed V2 readback fields.
2. Session 5 must keep its listener default-off until scheduled, then provide the correct pinned Development signer artifact and fresh signed permission/source evidence for this exact policy, member, installation and course. Routes are not to be activated by this implementation task.
3. Confirm whether first-time course binding is needed for the owner's current cache. If yes, define and test the separate initial-registration contract before acquisition; do not treat the replacement CAS as initial enrollment.
4. Re-review native source and opt-in Development build manifest, then prepare an archive only after the external contract gates are verified and a separate build instruction is issued.
5. At physical acceptance, test an acquisition only under the permitted provider authorization, then verify local signed envelopes → normalized 18-hole/tee associations → encrypted staged readback → metadata CAS receipt → signed V2 readback → activation. Test pre-CAS rollback and post-CAS forward recovery without changing existing rounds/scores.

## Shared handoff

Summary appended under the shared nonblocking `fcntl.flock` to `/Users/bob/Documents/Soulanova/Soulanova-website/docs/SOULANOVA_MASTER_HANDOFF.md` at `2026-11-30T14:20:12Z`. Canonical SHA-256 after append: `8d4c5d8f51e335a766a3999f5828f94c5d8200d2c996253b2f2878ad7f16009e`. Receipt: `/Users/bob/Documents/Soulanova/Soulanova-website/docs/handoff/receipts/SESSION3-20261130T142012Z-receipt.json`. Prior canonical and receipt ledger snapshots were archived. No intervening Session 4/5 handoff was overwritten.

No credentials, access tokens, private keys, signed real provider payloads, member identifiers, raw course payloads or cache contents are included here.

## Addendum — first-time course binding registration (2026-11-30 15:02 UTC)

**Supersedes the earlier statement that first-time binding is not implemented.** Source implementation is commit `a5400835005c75db956654419b12ea23317e904b`, on top of preserved cache transaction commit `6d1d891342e966f08133513a60ad21d17e81a9a`.

### What changed

- The native staging candidate now has an explicit `register` mode distinct from `replace`. Older encrypted journals decode with the existing `replace` behavior.
- For initial registration, native code requires that no local encrypted course cache exists, verifies signed permission/acquisition/access facts and source/identity bindings, and stages the complete normalized candidate encrypted separately. If an encrypted file exists but is corrupt or invalid, the operation fails closed; it is not treated as an empty cache. Registration starts at binding revision 0.
- The phone signs Session 4's exact create-only registration challenge with the enrolled Secure Enclave identity. Registration challenge/commit requests omit `signedAccess` and all course rows; they carry only the contract's signed source envelopes, proof and bounded candidate metadata. The server must reject a pre-existing/revoked binding without mutation and create revision 1 idempotently.
- The client requires the exact registration receipt for revision 1, then performs signed V2 readback against the same source hashes, normalized hash, metadata and update sequence. Only after readback matches does native code atomically activate the encrypted candidate. A lost/ambiguous commit retains the staged ciphertext and journal for idempotent forward recovery. Existing-cache replacement continues using its update action, previous-binding revision and backup/recovery semantics.
- Normal course acquisition retains the existing Session 5 mobile `/course-once` contract; it does not send full course rows to Session 4. The separate `/session5/course-detail-once` route has a different request schema and must not be substituted without matching the listener configuration.

### Validation

- Focused mobile acquisition + transaction tests: **30/30 passed**, covering first registration, existing-cache replacement, no source rows in CAS requests, exact `0 -> 1` revision, rejection of a registration conflict, pre-commit cleanup, ambiguous commit forward recovery, and 18-hole/two-tee synthetic normalization.
- Full serial mobile suite: **1,156/1,156 passed** (`node --test --test-concurrency=1 tests/*.test.mjs`).
- Native Swift encrypted-cache harness: passed in Development and commercial Release variants, including first registration, signed V2 revision-1 readback, activation, restart restoration, 18-hole validation, and duplicate-registration rejection.
- TypeScript passed; Expo lint: zero errors and one pre-existing unused-variable warning at `tests/individualHoleScoring.test.mjs:92`; Swift parse and `git diff --check` passed.
- No live provider request, provider credit, listener startup, backend request, route activation, hosted deployment, archive, install, or member-data mutation occurred.

### Session 4 / 5 coordination and remaining readiness

- Session 4 registration implementation: `29ee79d88dde1c20f3c531306803672a47ed3c31`; contract/documentation correction: `8327610bef5ee7e680bb67ca23b2cc4efd7f79d8`. Contract is the create-only 0-to-1 challenge/proof/commit flow described above. Session 4 reported focused tests and says the owner reports local PostgreSQL validation passed. Its latest clarification says the earlier PostgreSQL receipt covered the replacement migration, not registration SQL; the registration migration's own isolated PostgreSQL receipt is still needed to reconcile those statements. Hosted Development migration/function deployment remains unperformed and requires separate approval.
- Session 5 sequence alignment: `cbe29c5ed3f031252c5cb5aa16086aa8cfd3baa8`; acquisition route alignment supplied by the owner as `d1f30a5`. The Session 5 reviewer confirms the current mobile `/course-once` request shape is `{publicId, requestId}`; `/session5/course-detail-once` is a distinct route/schema. No listener was started and no fresh source permission was obtained.
- The mobile workflow automatically selects registration when the local encrypted cache is absent, and replacement when it is present. It removes the per-member manual binding-seed requirement from the client transaction. However, a paying-member production rollout is **not yet verified or ready to claim**: hosted registration migration/route, Production issuer/listener configuration, feature authorization, entitlement and signed source-permission provisioning remain gated. The owner-field implementation stays under the existing Development configuration; no Production gate was enabled.
- Therefore **source + synthetic test readiness: PASS; hosted/physical Build 78 readiness: NO-GO pending the registration SQL evidence and separately authorized hosted Development prerequisites; archive not created**. No provider permission is inferred from this code change.

Next: reconcile the Session 4 local registration-migration receipt; obtain separate authorization before hosted Development migration/route deployment or a provider request; then prepare a Build 78 archive only when integration configuration and signing gates are verified. Preserve the active-cache replacement and rollback behavior.

### Session 4 PostgreSQL validation reconciliation

Session 4 has now completed registration-specific isolated PostgreSQL validation. Receipt: `/private/tmp/soulanova-cas-pg-20261130T150524Z-c22666fa-validation.txt`; harness exit status 0, `RESULT=PASS`, `CLEANUP=PASS own_container_removed`. It checked migration/preflight/postflight hashes, applied the registration SQL locally after the base CAS migration, passed postflight, and exercised synthetic create/revision-1, idempotent retry, altered-proof replay denial, and existing-row conflict. Session 4 recorded the repeatable harness and receipt reconciliation in commit `61f1b563b4d3cc8614b3cb68d3765af96ef529cd`. This is local disposable-database evidence only; the hosted Development route/migration remain unmodified and gated.

### Canonical handoff receipt

First-registration implementation/test result appended and readback-verified under the shared nonblocking `fcntl.flock` on 2026-11-30T15:08:45Z. Canonical SHA-256: `9f862c94141e6c5b01ce60647971fa2aa0b842701fddbd65491efd6ff9ea7e28`. Receipt: `/Users/bob/Documents/Soulanova/Soulanova-website/docs/handoff/receipts/SESSION3-20261130T150845Z-receipt.json`. Prior canonical snapshot archived at `/Users/bob/Documents/Soulanova/Soulanova-website/docs/handoff/history/SESSION3-20261130T150845Z-prior-canonical-44df30b541fa8442.md`.

### Post-checkpoint Session 5 evidence (2026-11-30 15:24 UTC)

After the previous Session 3 receipt, Session 5 recorded commit `8f987a1eb987d4905fb1a3aa6f34d6c0d7d8d294` and an offline check of the retained Stony Ford signed cache permission. Signature and course/member/installation/association bindings verify, but the permission cannot authorize Build 78 acquisition: policy digest and native integration commit do not match, the request window has expired, and explicit `watchTransfer:false` is absent. This was read-only: zero provider requests/credits, no listener, no route activation and no Production change. The Build 78 V3/cache-access preflight is therefore still **NOT READY** until a fresh policy-matched permission with the required transfer restriction and signer/device binding is provisioned through an approved path. The existing permission/cache was not rewritten. Session 5 also reports its inert preflight has no network requests or credential reads and its listener remains stopped. This evidence does not invalidate the completed synthetic registration/replacement tests or Session 4 local PostgreSQL PASS, but it blocks physical/live acquisition.

### Latest checkpoint reconciliation receipt

After Session 5 appended the 15:24Z permission verification, Session 3 reconciled its status under the shared lock at 2026-11-30T15:37:20Z. Canonical SHA-256: `69fb2ec0c06121574c1e923bdeec7ce7927959d3fefa665fffa5a5162e23d2bc`. Receipt: `/Users/bob/Documents/Soulanova/Soulanova-website/docs/handoff/receipts/SESSION3-20261130T153720Z-receipt.json`.
