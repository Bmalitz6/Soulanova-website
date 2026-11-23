# Session 3 — Build 34 synthetic scorecard receiver failure and correction

Timestamp: 2026-11-23 23:47 UTC
Worktree: `/Users/bob/Documents/Soulanova/Soulanova-Session3-Outline-Interruption-Review-2026-11-18`
Branch: `codex/session3-outline-interruption-review-2026-11-18`

## Physical evidence and failure point

Owner reports Build 34 is installed on iPhone and Apple Watch, tapped **Send 18-hole synthetic scorecard**, and saw iPhone status `hole-1:scorecard-v2-authorization-unavailable`. The Watch still displayed “Ready for your round” and the expected licensed-authorization-unavailable message, with no fictional course.

The 18-hole button calls `sendSyntheticWatchScorecardV2Round`, which submits each fictional hole through `sendSyntheticWatchScorecardV2` and native `sendGolfScorecardV2`. The iPhone native method verifies owner-field/test fixture constraints, an already observed paired Watch, active/reachable WCSession, and exact `SYNTHETIC_FIXTURE` fields, then sends the synthetic message type over `WCSession.sendMessage`. The returned `hole-1:` receiver reason means the first message reached the Watch handler and received an application-level rejection; the batch stops at hole 1 and sends a volatile clear. It was not blocked by the licensed issuer.

Root cause: iPhone pairing records carry `pairingBindingSHA256`, a stable SHA-256 binding over Watch installation scope, receiver integration commit and Watch public-key hash. The Watch receiver mistakenly compared that field with `pendingChallenge().sha`, which is only SHA-256 of a fresh 32-byte nonce. These values are distinct by contract, so a valid synthetic packet was always rejected. The fresh pending-challenge age guard remains required and is preserved; it is not a substitute for stable recipient binding.

The reported `WCErrorDomain 7010` is from the separate SoulWalk snapshot `sendMessage` route. The synthetic scorecard path received a specific Watch-generated rejection reply, demonstrating its own message was delivered and routed. The 7010 is therefore not the cause of this synthetic rejection (it may still reflect an independent SoulWalk snapshot delivery error).

## Correction

Added a Watch-side stable-binding computation that reads the already enrolled Watch Secure Enclave public key without creating/replacing a key, obtains the existing Watch installation scope and receiver commit, and applies the same canonical binding formula as the iPhone. Synthetic upsert and clear messages now compare against this binding while retaining challenge freshness, Watch scope, fixture-only facts, expiry, sequence/replay, and member checks. The licensed V2 receiver, issuer, flag and payload path are unchanged and remain disabled.

## Validation

- Focused Watch V2, licensed Watch V2 separation, pairing enrollment and Watch-field navigation tests: **29/29 PASS**. The native Swift harness verifies an independently calculated stable-binding digest, rejects an ephemeral challenge hash where a stable binding is expected, and accepts the fixed synthetic 18-hole fixture sequence while retaining wrong-identity, replay, expiry and fictional-only checks.
- TypeScript: PASS (`npx tsc --noEmit`).
- Expo lint: PASS (`npx expo lint .`).
- `git diff --check`: PASS.
- No archive/build, installation, pairing reset, licensed transfer, provider request, backend change or Production action performed.

## Next action and gates

Commit contains only the receiver correction, focused tests and this pending handoff. Build 34 remains installed and unchanged; its Watch binary cannot receive the source correction. A Development iPhone/Watch update and one synthetic test are required after the owner separately approves the build/install. No licensed data should be transferred as part of that test. Physical acceptance is still pending.
