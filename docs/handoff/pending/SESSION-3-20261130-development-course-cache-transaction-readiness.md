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
