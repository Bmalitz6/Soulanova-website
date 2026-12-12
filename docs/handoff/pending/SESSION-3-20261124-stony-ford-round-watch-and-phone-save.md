# Session 3 — Stony Ford iPhone round save and Watch activation

Date: 2026-11-24

## Physical evidence

At 11:58 AM the owner simultaneously showed the iPhone rendering Stony Ford Hole 1 of 18 (par 5, 476 yards, handicap 3, STRACKA attribution and mapped hazards) and the paired Watch on “Ready for your round” with “Licensed scorecard authorization is unavailable.” The 11:51 AM iPhone scorecard screenshot showed a manual Hole 1 with 5 strokes / 2 putts and Save & Next Hole enabled, but the earlier 11:50 AM Phone Scorecard screenshot showed “Encrypted on-device readback could not be verified.” These are physical observations before the current source correction; no post-correction device result is claimed.

## Root causes from source trace

1. **Manual phone save:** `PhoneFieldScoring.persist` compared encrypted round readback using `JSON.stringify(readback.rounds) === JSON.stringify(next)`. The native Swift writer serializes with sorted JSON keys, then returns a dictionary through the React Native bridge; JavaScript object-key enumeration order is not a stable storage contract. A valid value-equivalent readback could therefore be rejected. `saveAndNext` returned without navigating when `persistAndSet` returned false. The save path does not require par, GIR, yardage, STRACKA facts, or Watch pairing; GIR is display-only.
2. **Phone scoring correction:** added `soulgolf/phoneRoundStorage.ts` to validate member/schema/round bounds and compare canonical JSON recursively with sorted object keys (array order retained). Manual Save & Next now persists the current strokes/putts and verifies encrypted readback before advancing; unknown par/GIR remains informational. A failed/mismatched readback leaves the hole selected and gives a retryable, actionable error. Local-only manual scoring remains separate from the cloud adapter.
3. **Stony Ford round-to-Watch break:** selecting a cached tee starts/persists the phone round and publishes its member/round/course/tee/hole identity. `SoulGolfHostScreen`'s automatic Watch handoff previously returned silently unless a separately delivered `DeliveredGroup` receipt matched the same course and tee. The physically shown Stony Ford course map does not itself create that delivered receipt. If the legacy derived sender is called, `SoulGolfTransientModule.deviceCacheSendWatch` explicitly rejects public course ID `2XS4FGGP` with `GOLF_WATCH_PROTOCOL_UNAVAILABLE`; it does not fall back to V1.
4. **V2 gate and status:** the signed sender in `soulgolf/licensedWatchScorecardV2.ts` is not called by the phone-round-start effect. It is default-off unless both owner-field-test configuration and `EXPO_PUBLIC_SOULGOLF_LICENSED_WATCH_V2_ENABLED=true` are present. The Watch receiver also requires `SoulGolfLicensedScorecardWatchV2Enabled=true`; the reviewed Build 40 Development archive set the licensed/derived Watch flags off. The Watch's prior generic status did not reveal whether a packet arrived. No separate entitlement failure was evidenced: the phone displays the course, and the first round-to-Watch branch is missing/mismatched signed packet/receipt. The new phone status distinguishes account/session mismatch, absent receipt, mismatched receipt, attempted delivery and rejection; no licensed data is queued for background delivery. Watch status now says no packet was received and identifies a disabled build gate when a message reaches that guard.

## Permission and data boundary

The provider’s public [Golf Intelligence Terms of Use](https://golfintelligence.com/terms-of-use/) effective July 1, 2025 define Normal Use as in-app golf play/score/navigation and list digital hole maps and scorecards (sections 1, lines 15–21); permit a specific-course device cache for up to one year (section 1, lines 29–36); require proprietary attribution to remain (section 4, lines 73–78); and permit transfer to a third party only as required for Normal Use inside the app (section 7, lines 85–86). Those terms do not expressly name Apple Watch or expressly prohibit same-app paired-Watch display. Therefore no categorical Watch-license prohibition is asserted. However, the current signed Watch V2 issuer/receiver contract accepts only a one-hole scorecard fact packet, does not carry hole graphics, and requires a signed recipient-bound permission that is not available to this phone-round-start path. Do not bypass the deployed gates. Existing iPhone FairwayMapper artwork is not in that signed schema; no Watch image/geometry transfer or live GPS accuracy is claimed.

## Changes and validation

- Added `soulgolf/phoneRoundStorage.ts`, integrated it into `PhoneFieldScoring.tsx`, and added `tests/soulgolfPhoneRoundStorage.test.mjs`.
- Added explicit Stony Ford Watch handoff state through `SoulGolfHostScreen.tsx` → `SoulGolfRoundOverview.tsx` → `PhoneFieldScoring.tsx`; it reports the exact reason a packet was not attempted/accepted instead of silently doing nothing.
- Reworded Watch V2 initial/disabled state in `watchos/SoulWalkWatchConnectivity.swift` to identify “no packet received” vs “feature disabled in this build.” Authorization checks are unchanged.
- Focused phone/round/Watch tests: **19/19 PASS**.
- `npx tsc --noEmit`: **PASS**.
- `npm run lint`: **PASS**.
- `git diff --check`: **PASS**.
- iOS Simulator Xcode build: `xcodebuild -workspace ios/mobileapp.xcworkspace -scheme mobileapp -configuration Debug -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build` — **BUILD SUCCEEDED**, including the embedded Watch target. Existing dependency warnings from React Native SVG / Expo Dev Launcher were non-fatal.
- No provider call, credit use, deployment, installation, pairing reset, cache/key/data clearing, or Production change occurred.

## Separate encrypted course-cache question

The 11:50 AM message “Encrypted on-device readback could not be verified” is emitted by the **phone round vault** flow shown on the Phone Scorecard screen; it is not the course-cache open result. At 11:58 AM the iPhone was already displaying the real Stony Ford hole facts/artwork, so that screenshot establishes a readable course record at that moment. No independent post-background course-cache failure was demonstrated in the supplied simultaneous evidence. The phone round storage correction cannot by itself repair the separate course cache. Preserve cache and keys; do not request the course again.

## Remaining status / next step

- Manual score save is corrected in source and synthetic/native-bridge-shape tested; physical 5-stroke/2-putt save → Hole 2 → return to Hole 1 → app restart remains **NOT physically verified**. A new owner-field build/install is required to test this source change; none was authorized or performed.
- The iPhone course selection does not yet start an automatic Stony Ford Watch handoff because there is no matching signed `DeliveredGroup` receipt and the V2 sender is not integrated into that effect. The source now tells the owner why. Do not represent the Watch as fixed.
- V2 remains default-off and no real Stony Ford packet was sent. Current contract supports the selected hole's signed par/distance fields, not a complete 18-hole course or illustrations. Do not fabricate missing facts or use the legacy sender.
- Existing phone/iPhone map display and previously reported Watch build remain unchanged; no new physical test was performed.
