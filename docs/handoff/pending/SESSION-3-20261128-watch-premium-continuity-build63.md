# Session 3 — SoulGolf Watch Experience and Build 63 Candidate

Date: 2026-11-28

## Implementation

- Source commit: `f142959ee4e48ca8372213e4845a986784c56eab`.
- Incorporated the already committed synthetic score/expiry continuity baseline `cd9295d`.
- Added a premium paged Watch experience: Hole Map, Distances, and Scorecard; explicit reference-yardage versus live-GPS states; 18-hole navigation; existing strokes/putts/penalties controls; encrypted journal saves; totals and return-to-hole navigation.
- Added an encrypted licensed-round identity marker containing member/device/pair/round identity and selected hole only. It stores no course name, tee facts, par, yardage, geometry, authorization, or expiry. Course facts remain volatile and are removed at authorization expiry. Scoring can continue from the existing encrypted event journal while course access is unavailable.
- Identity restoration fails closed on member, Watch, pairing-binding, or generation mismatch. An expired course packet is not restored or represented as active.
- No authorized hole illustration or live GPS target data is in the current signed packet. The Watch clearly reports both as unavailable; this candidate does not fabricate either.

## Validation

- Focused Watch suite: 78/78 passed.
- Full mobile suite: 1,102/1,102 passed.
- TypeScript: passed.
- Expo lint: passed.
- watchOS simulator build: succeeded.
- Signed iPhone + embedded Watch Development Release archive: succeeded.
- Development archive postflight verified both bundle identifiers, Build 63 metadata, Development team/signatures, embedded Hermes bundle and Supabase configuration, Watch receiver source marker, and that licensed V2 transfer is disabled.
- Archive manifest reports `installed: false`, `physicalDeliveryVerified: false`, and `physicalRestartAndRedeliveryVerified: false`.
- No device installation, provider request, route activation, Production change, or data mutation was performed.

## Artifact

- Archive: `/private/tmp/Soulanova-OwnerField-SoulGolf-WatchPremium-Build63-f142959.xcarchive`
- Feature manifest: `/private/tmp/Soulanova-OwnerField-SoulGolf-WatchPremium-Build63-f142959-feature-manifest.json`
- Manifest SHA-256: `a06b19d3fc7625aacc39eda90a75c41a345fb0738e80bf9f8956edf750f01a85`
- Bundle IDs: iPhone `com.soulanova.wellness`; Watch `com.soulanova.wellness.watchkitapp`.
- Both targets: version `1.0.0`, build `63`; Development signing team `3TYC2X852W`.
- Archive command used the existing `ios/mobileapp.xcworkspace` so CocoaPods targets were part of the build graph. The initial `.xcodeproj` attempt failed because it omitted Pods and could not find the generated `EXConstants.modulemap`; no dependency versions or lockfiles were changed.
- Direct-cache V3 client gate is enabled only in this owner-field Development candidate. Development gateway routes were not opened; no authorization attempt or physical Stony Ford Watch delivery is claimed. Production remains off.

## Remaining physical acceptance

Build 62 is the owner-reported installed baseline; Build 63 is not installed. After separately approved in-place installation, verify Watch view recreation/process relaunch, selected-hole continuity, score journal recovery, and that expired course facts remain absent until the iPhone completes the secured refresh flow. The current screen can show actual signed facts when an authorized packet is present; no such packet was newly issued or transferred in this work.

## SoulFuel configuration check (read-only)

The authenticated Development Supabase project was accessible. Its secrets API returns secret hashes rather than values, so the configured model identifier and numeric per-call/shared daily reservation budgets could not be verified from this environment. The existing three-scan cap was previously verified, but the reservation amounts cannot be checked against `3 × per-call ≤ shared daily budget`; therefore this check does not establish backend readiness for a real photo test. The existing $5 monthly OpenAI project spending limit was not changed, but its enforcement setting was not independently re-read through an authorized billing/configuration view here.

Owner-side action: have the authorized configuration operator run a read-only redacted verifier at the secret source. It should confirm model, per-call reservation, shared daily budget, three-scan cap, the budget inequality, and the unchanged $5 monthly hard limit, emitting only nonsecret values/status. No paid request or configuration change is needed for that verification.

Canonical master handoff was not overwritten; append this pending entry during the established shared-lock receipt reconciliation.
