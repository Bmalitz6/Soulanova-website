# Session 3 — SoulFuel + Watch V2 contract integration

## Integrated source scope

- Imported Session 1 SoulFuel mobile work from `3e050a4ffc32db92544725a307f327f10ac727c6` into the unified mobile app. Includes exact GTIN/barcode identity behavior, camera and photo-library selection, explicit photo consent, editable food/gram portions, member-scoped diary edits/deletes, tombstone handling, duplicate protection, and account-switch guards.
- Photo recognition remains **disabled** (`SOULFUEL_MEAL_SCAN_ENABLED = false`). The authenticated client validates the current Supabase user before a call, but the recognition endpoint, privacy controls, budget enforcement and provider authorization have not been independently verified or enabled. No provider call was made.
- Updated the Watch V2 round-18 receiver/sender context to Session 5 commit `9209097`: signed permissions now require `attributionEnvelopeSHA256` and `attributionSourceEvidenceSHA256`; the former must equal `sourcePermissionSHA256`; both must match the phone transport context. The obsolete `attributionSHA256` receiver requirement was removed from the issued-permission schema. Exact-field, source, identity, signature, revision, expiry, replay, empty-assets and no-persistence checks remain fail-closed.
- Corrected the legacy one-hole Watch `upsert` route to remain separate from the dedicated `upsertRound18` receiver. Existing 18-hole UI and score journal paths are unchanged.
- Watch AppIcon assets were preserved as-is. The icon catalog compiles when Xcode builds the combined scheme with the correct iOS + watchOS simulator destinations.

## Validation

- SoulFuel focused tests: 25/25.
- Watch V2 receiver, sender and native proof tests: 5/5; round-18 native harness covers 23 signed cases, including absent/mismatched attribution evidence, bad signatures, wrong identities/source, replay and expiry.
- Full mobile suite: 1001/1001.
- TypeScript `npx tsc --noEmit`: passed.
- Expo lint: passed.
- Watch target `xcodebuild` with `watchsimulator`: passed.
- Unified iPhone + Watch simulator build through `ios/mobileapp.xcworkspace`: **BUILD SUCCEEDED**.
- A direct `.xcodeproj` simulator invocation failed because it did not build CocoaPods targets (`EXConstants.modulemap` missing); the workspace build correctly includes Pods and succeeds. Forcing `-sdk iphonesimulator` onto both targets also produced a Watch AppIcon platform mismatch; the workspace + iPhone simulator destination selects watchsimulator for the companion and succeeds.

## Remaining gates

- No signed archive or physical installation was created in this integration step.
- The mobile phone challenge/proof issuer client is not complete. The existing native proof builder is the older one-hole schema, while Session 5 requires a signed all-18-hole cache-derived proof and two mTLS issuer requests. No native round-18 proof creator/request orchestrator is present yet.
- Real issuance remains correctly unavailable: Session 5's route is default-off, and the current native encrypted-cache `Permission` record does not contain the newly required signed attribution object/evidence hash. Older receipts must remain rejected; do not infer/rewrite attribution.
- Authorized Watch transfer remains disabled. `assetReferences` must stay empty; no licensed facts or graphics were sent to Watch.
- No provider calls, deployment, installation, data reset or Production change occurred.

## Build verification command

```sh
xcodebuild -workspace ios/mobileapp.xcworkspace \
  -scheme mobileapp -configuration Debug \
  -destination 'platform=iOS Simulator,name=iPhone 18 Pro Max' \
  CODE_SIGNING_ALLOWED=NO build
```

The command above is a compile check, not a signed owner-field archive or physical acceptance.
