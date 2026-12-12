# Session 3 — Watch V2 receiver alignment

**Recorded:** 2026-11-23 (local)
**Worktree:** `/Users/bob/Documents/Soulanova/Soulanova-Session3-Outline-Interruption-Review-2026-11-18`
**Branch:** `codex/session3-outline-interruption-review-2026-11-18`
**Implementation commit:** `397517b` (`fix(session3): align Watch V2 receiver revisions`)
**Issuer contract:** Session 5 `docs/mobile-integration/pending-updates/SESSION5_WATCH_V2_ROUTE_2026-11-23.md`, issuer commit `982ee79`.

## Implemented

- Updated the TypeScript, iPhone native, and Watch signed-permission validators to require the issuer's exact additional signed claims: `pairGeneration`, `pairRevision`, and `roundRevision`. Each remains a distinct positive safe integer; `sequence` remains a separate monotonic transport value.
- Added exact context binding from the sender through the iPhone bridge and Watch receiver. The Watch rejects mismatched pairing generation, lower pair/round revisions, stale sequence, replayed payloads, wrong member/phone/Watch/pair/course/tee/hole, malformed payloads, expired permission, and invalid ECDSA signatures.
- Retained the prior V1 and synthetic message schemas. Licensed V2 remains default-off; no licensed permission was sent or activated, and no provider/cache payload was used.
- Added an owner Development-only synthetic 18-hole path over the existing reachable-only `sendMessage` transport. It sends 18 separate `SYNTHETIC_FIXTURE` one-hole messages; the Watch assembles an ordered volatile in-memory scorecard and labels it as fictional, not licensed data or live GPS. Account/course/tee/order changes and expiry clear or restart the series. No persistent Watch API is used.

## Validation

- Focused Watch receiver and signed permission tests: **14/14 passed**.
- Native ECDSA harness: **20 signed cases passed**, covering valid payload, malformed/missing revision claims, invalid signature/tampering, identity and selection mismatch, expiry, stale pair/round revision, stale sequence, and replay. The same harness verified the synthetic 18-hole series stays ordered and resets on replay.
- TypeScript `npx tsc --noEmit`: passed.
- Expo lint: passed.
- Swift frontend parse for the iPhone bridge and Watch connectivity/view sources: passed.
- `git diff --check`: passed.
- A broader Watch test glob was **23/25**. Its two failures are unrelated stale tests: `soulgolfWatchDemo.test.mjs` references absent `soulgolf/watchDemoNative.ts`; `soulgolfWatchFieldNavigation.test.mjs` expects `OWNER_FIELD_BUILD_NUMBER = 23` while the existing build configuration is 33. No files for those failures were changed.

## Gates and next action

- No Build 34 was created or installed. The current physical Build 33 does not contain this receiver change, so physical synthetic display acceptance remains pending a separately approved signed Development build.
- Before licensed activation, Session 4/5 must resolve the issuer handoff's outstanding trusted monotonic `sequence` source. The issuer must provide it independently from `roundRevision`; the receiver deliberately does not alias them.
- The Session 5 issuer and licensed transfer remain disabled/default-off. No live licensed Watch transfer, issuer deployment, provider request, or STRACKA credit use occurred.

## Physical synthetic test steps after a future approved build

1. Install the separately approved Development iPhone/Watch build in place; confirm the existing Build 33 pairing remains active.
2. Keep the iPhone authenticated to the Development owner account and the paired Watch app foregrounded/reachable.
3. On iPhone, open **SoulGolf → Development tools → Watch V2 · synthetic test**.
4. Tap **Send 18-hole synthetic scorecard** once and wait for the accepted result.
5. On Watch, verify the 18 ordered hole rows, fictional course/tee labels, and the explicit “Synthetic fixture” / “not licensed course data or live GPS” label.
6. Do not interpret any row as Stony Ford or other STRACKA information. Confirm Watch data clears after its short expiry or an account/course invalidation.

Owner approval remains required before creating or installing that build. This update records implementation only; it does not activate licensed transfer.
