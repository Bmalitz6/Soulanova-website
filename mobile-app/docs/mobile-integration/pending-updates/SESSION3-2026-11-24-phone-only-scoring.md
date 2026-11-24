# Session 3 — Phone-only SoulGolf scoring

Date: 2026-11-24
Worktree: `/Users/bob/Documents/Soulanova/Soulanova-Session3-Outline-Interruption-Review-2026-11-18`

## Implementation

The existing iPhone scorecard already starts/resumes without a Watch, saves under the authenticated member scope in the encrypted device vault, supports stroke corrections and round totals, queues events offline, and syncs through the existing authenticated Development round-sync contract. The screen did not depend on Watch pairing.

Added selectable 9-hole front-nine and 18-hole rounds using the already verified 18-hole tee/par record. Nine-hole rounds retain 18-slot legacy-compatible storage but restrict scoring, navigation, totals, completion and score events to holes 1–9. Existing saved rounds without a duration remain 18 holes. Completion accepts only the selected playable holes.

Hardened event reconciliation: acknowledgements now remove only the submitted event IDs accepted by the server, preserving later phone/Watch events and newer edits. Watch journal score events project into the phone scorecard only when their event timestamp is newer than the member's local edit; out-of-range events are rejected. Duplicate IDs and monotonic sequence checks remain active.

The three approved Build 36 fixes remain ancestors of the source commit; no native pairing, cache, or Watch identity code was changed.

## Verification

- Focused field-round, round-sync, and owner-field tests: 21/21 passed.
- TypeScript: `npx tsc --noEmit` passed.
- Expo lint: passed.
- `git diff --check`: passed.
- No device build/install, backend change, provider request, licensed transfer, or Production action performed.
- Physical no-Watch scoring and hosted round persistence remain to be verified on-device; automated/source tests do not establish those results.

## Files

`PhoneFieldScoring.tsx`, `fieldRound.ts`, `roundSync.ts`, and the three focused test files listed in the implementation commit.

## Next action

Integrate the approved Session 1 SoulFuel barcode/photo candidate into this same Development mobile source without touching unrelated dirty files, then run the combined checks and prepare the requested signed Development archive. Installation remains separately gated.
