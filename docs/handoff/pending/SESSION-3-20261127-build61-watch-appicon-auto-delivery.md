# Session 3 — Build 61 Watch AppIcon and automatic delivery candidate

Date: 2026-11-27

## AppIcon finding and correction

- Compared the Watch asset catalog and `ios/mobileapp.xcodeproj/project.pbxproj` against the Build 60 source baseline (`81832af`). There is no AppIcon catalog or project-setting difference. The approved `AppIcon.appiconset` already contains `Soulanova-AppIcon-1024.png` as a universal watchOS 1024×1024 icon, and the project selects `ASSETCATALOG_COMPILER_APPICON_NAME=AppIcon`.
- Root cause of the earlier “no applicable AppIcon” failure: archive invocation forced `-sdk iphonesimulator`. That made `actool` evaluate the Watch catalog as an iPhone/iPad simulator asset catalog. It was a platform-selection error, not missing or incompatible artwork.
- The corrected archive wrapper requires `-destination generic/platform=iOS` and rejects explicit `-sdk`, allowing Xcode to select the iPhone device and embedded watchOS SDKs. No artwork or branding was modified. Build 61 archive log shows the Watch `actool` invocation targets `watch` on `watchos`; the compiled Watch `Assets.car` contains an `AppIcon` rendition named `Soulanova-AppIcon-1024.png`.

## Source and validation

- Automatic-delivery implementation commit retained: `da98dbb484512274f97d47447f4bc2dff1272456` (ancestor of candidate source).
- Build/archive wrapper and Build 61 metadata: `1e5087dc35e47e2b23a1d92eb3164b3c56b6b12b`.
- Hermes-safe artifact verification adjustment: `d5a3ae1c16f2c56b5335f867f68a84a17ac291d4`.
- Final source commit: `d5a3ae1c16f2c56b5335f867f68a84a17ac291d4`.
- Focused owner build-verifier tests: 19/19 pass.
- Full mobile suite: 1085/1085 pass.
- `npx tsc --noEmit`, `npx expo lint`, and `git diff --check`: pass.
- Native Release iPhone + embedded Watch archive: Xcode `ARCHIVE SUCCEEDED`; Watch AppIcon catalog compiled successfully for watchOS. Xcode emitted existing nonfatal Objective-C/Swift SDK warnings; no archive errors.

## Signed Development candidate

- Archive: `/private/tmp/Soulanova-OwnerField-SoulGolf-AutomaticWatchDelivery-Build61-d5a3ae1.xcarchive`
- Feature manifest: `/private/tmp/Soulanova-OwnerField-SoulGolf-AutomaticWatchDelivery-Build61-d5a3ae1-feature-manifest.json`
- Manifest SHA-256: `a2481127c29351cf01f04996ecc0e4f3ba4ace270de97df61657a78850ca5813`
- Deterministic archive tree SHA-256 (sorted relative paths plus each file's SHA-256): `8f0e35c1d6ca1c5425df0d73f3607a25921093a0683bed038fd53b03311a6569` (666 files).
- iPhone: `com.soulanova.wellness`, version 1.0.0, Build 61. Watch: `com.soulanova.wellness.watchkitapp`, version 1.0.0, Build 61. Both signed by Development team `3TYC2X852W`; strict deep signature verification passed. Both entitlements compare equal to Build 60.
- Embedded Hermes bundle is standalone (`expoUpdatesEnabled=false`), with verified Development Supabase configuration; values withheld. The owner-field V3 client gate is enabled in this Development archive, while service routes remain separately controlled. Licensed V2 Watch transfer and SoulFuel meal recognition are disabled.
- Postflight verifies compiled V3 schema/gate and authorization/success/bounded-retry status markers in Hermes, plus Watch V3 ACK and hard-expiry clearing markers. Existing source tests cover retries, ACK validation/idempotence, expiry and identity binding.
- No installation, V3 service activation, authorization attempt, provider request, Production change, or physical delivery test occurred. Manifest `installed=false`, `physicalDeliveryVerified=false`, `productionServiceEnabled=false`.

## Canonical reconciliation

The website canonical handoff is being changed concurrently (its handoff files are dirty and the existing receipt/lock state is active). To avoid overwriting another session's reconciliation, this result is preserved append-only here and should be reconciled under the established shared lock. No canonical master bytes were written by this task.

## Owner-approved physical installation — 2026-11-27

- Reverified the exact archive manifest SHA-256 (`a2481127c29351cf01f04996ecc0e4f3ba4ace270de97df61657a78850ca5813`) and deterministic archive tree SHA-256 (`8f0e35c1d6ca1c5425df0d73f3607a25921093a0683bed038fd53b03311a6569`). Both app bundles passed strict deep code-signature verification before installation.
- CoreDevice identified the connected physical iPhone 18 Pro Max (`00008160-00127D3E3690000A`) and physical Apple Watch Ultra 3 (`00008310-0001029E3A60E01E`). Read-only preflight showed iPhone Build 60 and Watch Build 59; no simulator target was used.
- Installed iPhone Build 61 in place with `devicectl device install app`; CoreDevice returned success. Installed the embedded signed Watch companion in place on the connected physical Watch; CoreDevice returned success. No uninstall, reset, pairing change, container clear, backend request or V3 authorization request occurred.
- Post-install CoreDevice inventory reports iPhone `com.soulanova.wellness` Build 61 and Watch `com.soulanova.wellness.watchkitapp` Build 61. Both app containers are accessible through CoreDevice. The phone and Watch apps both launched successfully without Metro; process inventory showed the iPhone `mobileapp` and Watch `SoulwalkWatch Watch App` processes running.
- Existing application data was preserved by in-place replacement. CoreDevice confirms the iPhone data container remains present and accessible. This installation verification did not decrypt or inspect member records, so the Stony Ford round's current account revision, score-event count, authentication state, and V3 READY predicate are not independently confirmed by this receipt.
- V3 routes were not activated and no live authorization attempt was made. No Stony Ford packet reached the Watch during this install/launch step. Before the previously scoped physical test, the owner must open the existing **SoulGolf → Development tools → Round readiness → Refresh Readiness** screen and confirm active/incomplete Stony Ford White, valid server revision, zero pending events, and READY. Session 5 must reconfirm the one-attempt Development authorization scope and keep both routes disabled until that readiness is observed; no attempt should occur if any check fails.

Canonical website handoff remains in concurrent reconciliation. This addendum is appended to the pending Session 3 update; no canonical handoff bytes were changed.

## Build 61 V3 request recovery and Watch continuity — 2026-11-27

### Source commits

- `638fb827fa6150005506660c4458fa3928d8b96d` — restore the authenticated, member-scoped, READY Stony Ford round from the encrypted phone journal on runtime readiness, phone foreground and Watch reconnect; explicitly re-arm authorization even when the React round was already open; reject background preparation before native challenge/network work; persist only synthetic fixture state and synthetic scoring in a dedicated encrypted Watch vault, restoring only for the same member/device/pair/round within original expiry.
- `695d52a3978eb104b383381955f96993306afce5` — adjust the gated native bridge assertion for additional owner-only V3 diagnostics.
- `5c09802eee1ef015af3298e21d9bf4ef1818585f` — Build 62, artifact postflight markers for phone recovery and Watch continuity.
- `9b496eda8cb7a07d704434014389733a790092b8` — align the Watch postflight with strings retained by Release compilation.
- `af3751341ad43bc75a5db2246a653624c0043f21` — denied-photo-library Settings recovery in the consolidated Development app.

### Validation

- Focused V3 request/recovery and Watch continuity suites: **39/39 pass** before the final build-wrapper and SoulFuel test additions; later focused V3/Watch/SoulFuel coverage: **32/32 pass**.
- Full mobile suite after all source changes: **1,095/1,095 pass**.
- TypeScript, Expo lint, Swift parsing and `git diff --check`: pass.
- iOS and watchOS simulator Xcode Debug builds: `BUILD SUCCEEDED` for both targets. Signed Release iPhone + embedded Watch archive: `ARCHIVE SUCCEEDED`.
- Build 62 postflight verified the Development Supabase public configuration without printing values, standalone Hermes bundle with Expo Updates disabled, both signed target IDs/builds, team `3TYC2X852W`, Development V2 signer pin, explicit Development V3 client gate, licensed V2 transfer disabled, and the new phone/Watch continuity markers.

### Build 62 candidate

- Archive: `/private/tmp/Soulanova-OwnerField-SoulGolf-WatchContinuity-Build62-af37513.xcarchive`
- Feature manifest: `/private/tmp/Soulanova-OwnerField-SoulGolf-WatchContinuity-Build62-af37513-feature-manifest.json`
- Manifest SHA-256: `2b4b4a54fb4ca14cf09658393a32dfd68d40460aa05f05d04f68ddf49b3e7c04`
- iPhone: `com.soulanova.wellness`, Build 62. Watch: `com.soulanova.wellness.watchkitapp`, Build 62. Strict/deep signatures pass for both. Archive is self-contained; no Metro.
- V3 is opted in only for this owner-field Development archive; both server routes remain separately controlled and were not opened or contacted. Licensed Watch V2 is disabled.
- Synthetic preview continuity uses a dedicated encrypted, non-backed-up Watch vault, constrained to the fixed fictional fixture and its original validity/identity binding. Licensed V3 course facts remain memory-only and are cleared at expiry/invalidations.
- SoulFuel photo recognition remains **disabled** in this archive because the required model/spend/reservation configuration has not been securely verified. The requested photo-library recovery is present: a denied permission is detected and the Scan My Meal screen offers **Open Settings** while camera/manual entry remain available. No photo request/provider call was made.
- No Build 62 installation or physical transfer/restart test occurred. Installed devices remain at their previously reported Build 61 state. Physical V3 request/reachability and Watch relaunch/expiry continuity remain to be verified on an owner-approved installation, with Session 5 routes still disabled unless a separately authorized controlled test is arranged.

The canonical master handoff remains under concurrent shared-lock reconciliation; this is append-only pending evidence and does not overwrite canonical content.

## Build 61 automatic-delivery trigger investigation

- Reviewed `SoulGolfHostScreen.tsx`, `PhoneFieldScoring.tsx`, `directCacheWatchV3.ts`, `watchRoundDeliveryRetry.ts`, and the focused round/Watch tests. The eligible-round trigger is not restricted to a fresh Resume tap: `PhoneFieldScoring` publishes the current incomplete round identity on start/resume/restore; the host effect maps a valid Stony Ford identity with `serverReady`, a nonnegative confirmed revision, current member, and course/tee into `watchRoundRetry.setIntent`. `setIntent` immediately starts metadata-only authorization. That preparation does not wait for Watch reachability.
- A Watch on its clock face explains why the eventual WatchConnectivity send might wait; it does **not** explain absence of the preceding HTTP authorization request. Build 61 holds only a signed metadata authorization in memory, sends only when WCSession is reachable, retries delivery with bounded delays, refreshes at most within its bounded authorization-cycle count, and stops/clears on expiry or invalidated identity. There is no durable queue or iOS background task for authorization.
- AppState `active` calls `foregrounded()` on the in-memory coordinator. If iOS suspended the phone app while asleep, JavaScript, network calls, reachability callbacks and JS expiry timers do not execute during that interval. Therefore the owner-reported asleep iPhone is a sufficient and evidence-consistent reason no request arrived during the temporary route window. The available evidence does not prove whether an earlier trigger had fired before sleep or whether the identity intent remained armed at that exact time.
- Build 61 has no timestamped/persisted V3 stage diagnostic. `watchRoundRetry.inspect()` exists only as an in-memory object method and is not wired to the member UI or logs. The scorecard displays member-friendly status, not a distinction between trigger, local gate, network attempt and HTTP rejection. Source inspection cannot recover a past device state; gateway absence alone cannot distinguish a suspended process from a client-side preflight rejection.
- Focused test commit `7ad03d0a865de37532ddaa73f70d0ee695d6f1a0` adds an already-open eligible-round foreground-resume case without a second Resume action. Focused Watch/round suite: 27/27 pass. Existing tests also cover authorization before reachability, delivery on reachability, bounded retry, expiry and strict identity invalidation. No functional defect was demonstrated; no application source/build change was made.
- Coordination sent to Session 5: keep routes disabled until round readiness and the one-attempt scope are reconfirmed. For the next single controlled attempt, first ensure the iPhone is awake/unlocked with the already-ready Stony Ford White scorecard foregrounded; then open the approved routes, observe the existing scorecard status/time while the Watch is still on its clock face, and only after course access reaches the waiting state bring SoulGolf to the Watch foreground. This distinguishes authorization preparation from Watch delivery without spending a provider request. Do not open a route window while the iPhone is asleep.
