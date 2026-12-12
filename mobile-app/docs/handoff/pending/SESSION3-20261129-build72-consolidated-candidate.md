# Session 3 — Consolidated Development Build 72 Candidate

Date: 2026-11-29

## Integrated source

- Current source commit: `cbee6c9fad40c2f6089870d4eab30eb7535e4801`.
- Readiness correction commit: `fc2772a794e47a86e0b666bf4dc8abfe5822f5b6`.
- Golf source includes the already-approved round registration (`8274ce3`), passive course browsing (`cd56428`), Build 71 pairing/snapshot correction (`bc671b3`), readiness identity correction (`fc2772a`), typed course/hole IDs, premium Watch pages/controls, and scoring continuity.
- Fuel source includes working authenticated photo recognition and consent/review flow, USDA search and member-confirmed match (`6bc91f3`, `8e5b916`), portion-scaled nutrition and saved diary provenance. Existing pending diary synchronization state is preserved.
- Owner-field build metadata is advanced to Build 72. The archive wrapper has separate explicit Development opt-ins for Golf V3 and Fuel recognition; the combined configuration test confirms both are true simultaneously. Production remains fail-closed and licensed Watch V2 remains disabled.

## Validation

- Focused combined Golf, Watch, V3, readiness, SoulFuel recognition, USDA matching, diary, and archive-configuration tests: **89/89 passed**.
- TypeScript: passed.
- Expo lint: zero errors; one warning in `tests/individualHoleScoring.test.mjs` for an unused `selected` variable.
- Swift frontend parsing for the iPhone/Watch V3 bridge and receiver sources: passed.
- Xcode workspace scheme discovery: `mobileapp` present.
- Full mobile suite: **1,121/1,125 passed**. Four unrelated environment/fixture failures: one missing website Meditation production-audio directory (`/private/tmp/Soulanova-website/app/meditation-audio/production`) and three tests requiring absent sibling Session 5 checkouts under `/private/tmp/SoulGolf-Session5-STRACKA-GPS`. No failures were in the combined readiness, Watch, photo recognition, USDA, diary, or archive-gate tests.
- Owner-field preflight with both opt-ins and Development signer-pin validation passed; configuration values were withheld.
- Xcode Release archive with embedded Watch target: **ARCHIVE SUCCEEDED**. Xcode emitted existing third-party deprecation/concurrency and run-script-output warnings; they did not prevent either target from compiling or signing.

## Archive and signing evidence

- Archive: `/private/tmp/Soulanova-OwnerField-SoulGolf-SoulFuel-Combined-Build72-cbee6c9.xcarchive`.
- Feature manifest: `/private/tmp/Soulanova-OwnerField-SoulGolf-SoulFuel-Combined-Build72-cbee6c9-feature-manifest.json`.
- iPhone: `com.soulanova.wellness`, version 1.0.0/build 72. Watch: `com.soulanova.wellness.watchkitapp`, version 1.0.0/build 72.
- Both bundles pass `codesign --verify --deep --strict`; both signed team entitlements and embedded profile team/application IDs match `3TYC2X852W` and their respective bundle IDs. Both profiles are valid, include the currently available leaf certificate, and carry Development `get-task-allow`.
- The earlier identity concern was a display-name interpretation error: certificate suffix `67VN533435` is not the signing Team ID. The Build 71 archive leaf certificate SHA-1 exactly matches the existing valid identity in the login keychain. The same existing app and Watch profiles were available in Xcode's profile store and successfully used. No certificate was generated or replaced, and no team was changed.
- Manifest SHA-256: `67d906bd7dbc188afb41f6e86849729c49e25fe82161c85842376d8084969503`.
- Embedded Hermes bundle SHA-256: `1977dafdadd6604e78b16b45dd736064c9ca62d7c475a7f8d9fd133dfe76bb92`.
- iPhone executable SHA-256: `841e50621a5b5ed6880f4cfdb2e4e3334a641f42f165add4f2bd96c832df15ea`.
- Watch executable SHA-256: `687bf256247d6d7c1bc12e1c3afbc550318b2912653ce32807d8bb6290f2b285`.
- Embedded iPhone profile SHA-256: `48a9ff4a81c2eca25120fa2d0f4f26c7be2b51829a37ed0d09e5a7ce8111347c`.
- Embedded Watch profile SHA-256: `e8b88fbec1d13180fd1c0eea9f2c4828b0a449bb8f57f7ef8c0087a59d986042`.
- Archive manifest confirms both Development gates enabled, Production meal recognition fail-closed, licensed Watch V2 disabled, standalone Hermes bundle (Expo Updates disabled), and `installed: false`.

## Remaining acceptance gates

- **SoulGolf:** The latest physical Stony Ford encrypted-cache snapshot has not produced `cache_snapshot_verified`. The signed Build 72 candidate contains the corrected readiness selector, but the native snapshot and real Watch delivery remain physical acceptance gates. No V3 route was activated.
- **SoulFuel:** Recognition, USDA matching, and local diary round-trip are covered by fixtures. Existing physical diary rows remain pending sync; deployed RPC/feature-flag account-sync readback was not verified in this task. No provider request, database mutation, budget change, or paid call was made.
- No installation, gateway activation, provider request, data reset, or Production change was performed.

## Owner-approved Build 72 physical installation

- Pre-install inventory read Build 71 on both the approved iPhone 18 Pro Max (`00008160-00127D3E3690000A`) and its connected paired Apple Watch Ultra 3 (`00008310-0001029E3A60E01E`).
- Rechecked the approved manifest SHA-256 (`67d906bd7dbc188afb41f6e86849729c49e25fe82161c85842376d8084969503`), Hermes SHA-256 (`1977dafdadd6604e78b16b45dd736064c9ca62d7c475a7f8d9fd133dfe76bb92`), both deep signatures and manifest target identities before installation.
- Installed the iPhone app in place; CoreDevice returned success. Installed the embedded Watch app in place; CoreDevice returned success. No uninstall, reset, pairing operation or data clearing was used.
- Post-install CoreDevice readback: iPhone `com.soulanova.wellness` build 72 and Watch `com.soulanova.wellness.watchkitapp` build 72. `--require-container-access` succeeded for both app containers.
- Both process-launch commands succeeded. The Watch screenshot shows SoulGolf's “Ready for your round” home and “No signed Stony Ford round packet has been received from iPhone.” This is not a course-delivery pass.
- The iPhone process is running, but its captured display shows an active Messages/SharePlay overlay rather than Soulanova. The in-place install/container-access check does not reveal member diary rows or confirm the visible iPhone feature screens.
- A read-only copy of the iPhone app preference plist was used to extract only the bounded V3 diagnostic array. Events emitted after Build 72 launch include `app_foregrounded`, `round_state_restored / encrypted_ready_round_recovered`, and `round_intent_armed / eligible_round_selected`; a later Watch-reachable restore repeats the recovered/armed events. This indicates the existing member-scoped server-ready Stony round passed the recovery predicate, but the diagnostic panel was not opened/refreshed, so its displayed tee, numeric revision and exact pending-event count were not read back.
- Latest post-install diagnostic history contains no `authorization_preflight_started`, `cache_snapshot_verified`, or request/network stage. The iPhone records `app_inactive` shortly after the fresh restore/armed events. An older `snapshot_course_or_tee_selection` event remains in the bounded history at 14:00:13 UTC; the native log does not include a build number, so it is not attributed to Build 72. The new readiness-selector fix is present in Build 72's embedded Hermes bundle.
- Build 72's verified embedded manifest keeps SoulGolf direct-cache V3 and SoulFuel recognition enabled in Development. No V3 route was activated and no paid STRACKA, OpenAI, or USDA request was made.
- Existing application containers remain accessible, but the precise Stony Ford White display, fresh readiness-panel values, SoulFuel Lunch rows, and USDA matching screen require the iPhone UI to be brought to Soulanova and navigated. No diary or round data was changed.
- Build 72 installation and process-launch evidence is actual physical CoreDevice evidence; it does not establish licensed Watch delivery, meal recognition, or diary server synchronization.
