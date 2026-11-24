# Session 3 pending update — Round-18 phone issuer client

Date: 2026-11-24

## Work completed

- Added `soulgolf/round18IssuerClient.ts`, a typed coordinator for the Session 5 V2 round-18 sequence: authenticated source request → signed challenge validation → cache-bound Secure Enclave proof → authorize request → pinned-key permission verification → existing `upsertRound18` sender.
- The coordinator binds the active member, installation, round/revision, course/tee and ordered 18-hole snapshot; rejects expired/malformed challenge envelopes and attribution/source-hash mismatches; reserves each challenge locally before proof generation; rechecks account/round state around each asynchronous boundary; and does not call the Watch sender unless the native verifier accepts the final signed permission.
- The actual application entry remains fail-closed unless the owner Development field-test gate and `EXPO_PUBLIC_SOULGOLF_LICENSED_WATCH_V2_ENABLED=true` are both present. No feature flag was enabled.
- Added `tests/soulgolfRound18IssuerClient.test.mjs`; its successful issuance case uses a synthetic adapter fixture. The fixture does not contact the issuer, sign with a device key, deliver course data, or prove physical behavior.

## Validation

- Round-18 issuer client + existing signed receiver/sender tests: **9/9 passed**.
- Full mobile suite: **1007/1007 passed**.
- TypeScript: `npx tsc --noEmit` **passed**.
- Expo lint: `npx expo lint` **passed**.
- Pinned historical manifest test: **1/1 passed**.
- `git diff --check`: **passed**.
- No provider request, issuer request, Watch transfer, build, installation, deployment, pairing change, or data mutation occurred.

## Remaining integration blockers — client is not yet end-to-end connected

The JavaScript coordinator requires four native methods on `SoulGolfTransientModule`: `deviceCacheRound18Challenge`, `deviceCacheCreateRound18Proof`, `deviceCacheAuthorizeRound18`, and `deviceCacheVerifyRound18Permission`. **None is currently implemented or exported.** It therefore returns `round18-native-mtls-client-unavailable`; active-round selection is not yet wired to a functioning native issuer client. The synthetic coordinator test injects a mock adapter and must not be described as issuer or Secure Enclave acceptance.

The required native implementation must use the existing mTLS/client-certificate identity and Session 5 routes exactly:

- `POST /session5/scorecard-watch-v2-round18-challenge`
- `POST /session5/scorecard-watch-v2-round18-authorize`

It must derive signed cache envelopes, the 18-hole digest, attribution, and facts from `restoreCloud`, verify the challenge with the approved pinned issuer key, sign the exact canonical proof with the existing enrolled Secure Enclave identity, and independently verify the returned permission before exposing it to JavaScript. The existing `SoulGolfWatchIssuerTransport` only implements the legacy derived-watch route; the one-hole proof helper cannot be reused as the round-18 proof.

Additionally, `SoulGolfDeviceCourseCache.Permission` has no signed `attribution` object or `attributionSourceEvidenceSHA256`. The Session 5 issuer explicitly denies missing/mismatched signed attribution. Existing cache permissions must not be rewritten or assigned inferred attribution. Real Stony Ford issuance remains unavailable until a legitimately authorized signed source receipt contains those fields and Session 5/4's Development route, context adapters, signer and sequence store are ready. No issuer readiness or live endpoint call was attempted.

## Handoff reconciliation

The canonical master was not edited. At inspection the persistent shared lock file points to the latest Session 3 receipt, but the current canonical SHA-256 is `a4df6a9e9fd385d4fb719adc38e2558a0ebe6c5cd3f167cd4702770b1963ed83`, which does not match that receipt's recorded post-update hash `52e02795b985f09b5f672ec6ef43534888daa189976ba266dccc33cc55c5128f`. Per the established lock/receipt procedure, this append-only pending update is preserved for reconciliation after the canonical receipt is repaired. No shared website files were changed.
