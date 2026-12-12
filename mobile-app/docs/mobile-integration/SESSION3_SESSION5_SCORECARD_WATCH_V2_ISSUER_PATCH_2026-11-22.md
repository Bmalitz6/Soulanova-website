# Session 3 → Session 5: Scorecard Watch V2 issuer integration patch

Status: **handoff patch only; not applied to Session 5**. The Session 5 checkout is a separate worktree and contains uncommitted owner work. Do not edit or stage it from Session 3.

## Checked source boundary

- Session 3 writable checkout: `/Users/bob/Documents/Soulanova/Soulanova-Session3-Outline-Interruption-Review-2026-11-18`, branch `codex/session3-outline-interruption-review-2026-11-18`, HEAD `d5204727b0960f1e33b119156be5d3e8a6b7eb83`.
- Session 5 checkout: `/Users/bob/Documents/Soulanova/SoulGolf-Session5-STRACKA-GPS`, branch `codex/session5-stracka-gps-retest-2026-11-16`, HEAD `4f6c50fde90716fdd4330ea812dd9ed1675542b0`.
- `developer/session5/scorecard-watch-v2-permission.mjs` exists only in the Session 5 checkout and is untracked there. Its dependency `development-enrollment-v2.mjs` exists in that checkout.
- Session 5's uncommitted `derived-watch-issuer.mjs` serves `/session5/derived-watch-permission` and returns `soulgolf.derived-watch-issuance-response.v1` / `signedDerivedPermission`. Its existing TLS mux dispatches only that route. The scorecard V2 helper is not imported or invoked by the route or mux.
- The Session 5 checkout has pre-existing modified and untracked files. None were changed by Session 3.

## Required Session 5 patch

Apply this only in Session 5 after its owner commits or explicitly hands off the issuer source. Do not repurpose or change the existing derived-permission route.

1. Add a dedicated opt-in handler for `/session5/scorecard-watch-v2-permission` in the existing mTLS server. Keep the current listener and V1/derived routes unchanged. Default configuration must return unavailable/423 and must not call member lookup, device lookup, source readers, or signer.
2. Import `createScorecardWatchV2Permission`, `signScorecardWatchV2Permission`, and `validateScorecardWatchV2Permission` from `scorecard-watch-v2-permission.mjs`. Use the existing enrollment signature helper and existing CA signing key provider; never add a key source or listener.
3. Derive course, tee, hole, source hashes, source timestamps, member, phone installation, Watch installation, pairing digest, round, sequence, entitlement revision and provider update revision from authenticated runtime state and verified source records. Treat request values only as selectors/challenge bindings. Reject client-supplied course values that disagree with the authorized record.
4. Require the existing TLS+mTLS peer certificate, verified Supabase member, enrolled device and active paired-Watch binding. Verify the phone's signed binding and source permission/acquisition/access records through the existing Session 5 validators before constructing the V2 permission.
5. Clamp `expiresAt` to the minimum of issuer lease, source expiry, acquisition expiry and verified access/entitlement expiry. Consume the challenge once with exclusive-create replay protection. Recheck account/device/pairing/source state immediately before signing and before returning. Respond `private, no-store`; return only the signed V2 envelope and zero-provider/zero-paid-request counters.
6. Mount the dedicated path in `serve-device-course-cache-access.mjs` using the existing optional issuer config. Keep the config default-off and require separate owner permission plus provider permission before activation. No route or config should activate merely because code is present.

## Session 3 transport adaptation after issuer route is committed

The existing Session 3 transport at commit `d5204727b0960f1e33b119156be5d3e8a6b7eb83` is deliberately synthetic-only: it accepts only `sourceClass: SYNTHETIC_FIXTURE` and `permission.mode: SYNTHETIC_TEST_ONLY`. Do not relax that validator.

Add a separate licensed V2 adapter and native receiver path after the issuer response contract is frozen:

- Phone obtains the signed envelope from the dedicated issuer route over the existing authenticated, pinned Development channel. Verify the envelope against the approved signer pin and current identity before constructing the Watch message.
- Send only the signed permission envelope and its exact allowlisted scorecard fields using reachable-only `WCSession.sendMessage`. Do not use `applicationContext`, `transferUserInfo`, file transfer, or any persistent Watch store.
- Watch verifies the signature and exact member/phone/Watch/pair/course/tee/hole/round/sequence/expiry bindings before exposing the snapshot in RAM. Keep it separate from the synthetic decoder and from the derived-geometry protocol.
- Clear RAM state on timeout, account/pair/course changes, invalid signature, revocation, unpairing, or app lifecycle invalidation. Expiry is bounded by original source expiry; no permission may extend it.
- Real-data path remains feature-disabled until Session 5's provider permission and Development issuer activation are separately approved. This document does not authorize either.

## Required integration tests before activation review

Issuer: default-off; wrong route/method; unauthenticated member; wrong member/device; stale/unpaired Watch; changed source digest/selection; unsupported fields; expired/revoked entitlement; expiry clamping; challenge replay; signer not called on rejection; signed response verifies; no-store response; zero provider/paid requests.

Phone/Watch: valid signed synthetic integration fixture; invalid signature/pin; wrong member/device/pair/course/tee/hole/round; stale sequence/replay; source expiry and access expiry; account/course/pairing change clearing; unreachable Watch; volatile-only storage assertion; existing Session 3 synthetic test suite unchanged and passing.

## Current readiness

This patch note makes the cross-worktree implementation request actionable. It is not evidence that issuer-to-transport integration exists. The blocker is **workspace ownership/access plus incomplete route wiring**, not a missing cryptographic dependency: the permission helper's imported signing dependency is present in Session 5, but the route/mux does not consume the helper. No real data was sent, issuer activated, service deployed, or device build/install performed.
