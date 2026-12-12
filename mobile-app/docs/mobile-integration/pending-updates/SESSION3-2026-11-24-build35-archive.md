# Session 3 — Build 35 Development archive verification

**Timestamp:** 2026-11-24 UTC  
**Worktree/branch:** `/Users/bob/Documents/Soulanova/Soulanova-Session3-Outline-Interruption-Review-2026-11-18`, `codex/session3-outline-interruption-review-2026-11-18`  
**Approved correction:** `bb96d024e9c4db50d5e6f4bc2f8f156c80af85b7`  
**Build metadata commit:** `535996f2df0021c75658c6e0d6e0bc7844e67028`  
**Source snapshot:** clean `git archive` of `535996f2df0021c75658c6e0d6e0bc7844e67028`; this includes the approved correction and Build 35 wrapper/test update. Uncommitted Daily Inspiration files and all other worktree-only changes were excluded.

## Archive

- **Archive:** `/private/tmp/Soulanova-OwnerField-WatchV2Synthetic-Build35-535996f.xcarchive`
- **Build:** iPhone 35; embedded Watch 35; short version `1.0.0`.
- **iPhone bundle:** `com.soulanova.wellness`.
- **Watch bundle:** `com.soulanova.wellness.watchkitapp`.
- **Development project:** `rhkaerduobytsmezllpe`; Development owner-field config preflight and archived bundle postflight passed. Supabase values were not printed in the report.
- **Receiver provenance:** both app plists identify source commit `535996f2df0021c75658c6e0d6e0bc7844e67028`.
- **JS bundle SHA-256:** `1327ef21c941bf6a4da9ba66ef690f33aa2dfa7f1004c9f636094f61c476f12c`.
- **iPhone executable SHA-256:** `822fafaf992c10a401033321aca3c88e37bb779718386a5e04fa50d6e71cea74`.
- **Watch executable SHA-256:** `fd5565d280db7818e2cbee6569750a063ebcfbae5d9f9edc8dcb5f1fb41f64db`.
- **App Info.plist SHA-256:** `d835f49334737664472cd849ce9b85972750f1520718ada7215d21da26290da6`.
- **Watch Info.plist SHA-256:** `d17bed3c5768d1307cfe82e398c7fd34f1ec0519b7e39b74c3198b8871fab712`.

## Verification

- Development configuration preflight: **PASS** (values withheld).
- Focused tests covering owner-field archive configuration, synthetic Watch V2, licensed-path separation, pairing and Watch-field navigation: **40/40 PASS**.
- TypeScript, Expo lint, Swift frontend parse and `git diff --check`: **PASS**.
- Xcode iPhone + embedded Watch archive: **ARCHIVE SUCCEEDED**. Build 35 was injected through the existing owner-field wrapper; the Watch target is embedded.
- Post-archive wrapper verified both required Development Supabase public settings are in the JS bundle and the Watch receiver provenance value matches the reviewed source snapshot.
- `codesign --verify --deep --strict`: iPhone and Watch **PASS**.
- Both signed by `Apple Development: Robert Malitz (67VN533435)`, Team `3TYC2X852W`; leaf signing-certificate SHA-256 is `0e34dda2eb64061324551093304a41f18377567d951bf420e415df1516e81eba`, matching both iPhone and Watch Build 34.
- iPhone and Watch bundle identifiers and Build 35 versions verified. Extracted entitlements match the corresponding Build 34 app entitlements exactly.
- The archived iPhone JS bundle contains the fictional 18-hole synthetic sender markers. The Watch executable contains the stable pairing-binding implementation and synthetic receiver markers.
- `SoulGolfLicensedScorecardWatchV2Enabled` is empty/default-off in both app plists; `EXPO_PUBLIC_SOULGOLF_LICENSED_WATCH_V2_ENABLED` is absent from the Development env file. Derived Watch transfer remains `NO`. No licensed transfer was enabled.
- **Non-blocking Xcode warnings:** existing script phases run every build because output dependencies are undeclared; third-party Expo/RNSVG warnings include an internal Expo module provider warning and Objective-C missing-super/unused-function diagnostics. Archive and signing succeeded.

## Installation / physical acceptance

**Not installed, as directed.** Build 34 remains installed on iPhone and Watch; this archive has not been launched or tested physically. Do not treat archive success as physical synthetic-scorecard acceptance.

At archive verification time, CoreDevice listed the physical iPhone 18 Pro Max as connected: `00008160-00127D3E3690000A`; the paired Apple Watch Ultra 3 was also connected: `00008310-0001029E3A60E01E`. No installation command was executed.

After separate owner installation approval, the in-place iPhone command is:

```sh
xcrun devicectl device install app \
  --device 00008160-00127D3E3690000A \
  /private/tmp/Soulanova-OwnerField-WatchV2Synthetic-Build35-535996f.xcarchive/Products/Applications/mobileapp.app
```

The paired Watch companion is embedded in the signed iPhone app. Confirm it updates to Build 35 through the paired Watch workflow; if it does not auto-update, use iPhone Watch app → My Watch → Available Apps → Soulanova → Install. Do not uninstall, erase, reset pairing, or clear data.

After an approved in-place update, with SoulGolf foregrounded on Watch, owner can use iPhone SoulGolf → Development tools → Watch V2 · synthetic test → **Send 18-hole synthetic scorecard** once. Accept only **Fictional Test Course** and its fictional label. No Stony Ford/STRACKA transfer is part of this test.

## Boundaries

No app installation, pairing reset, backend change, licensed transfer, provider call/credit, or Production change occurred. Build 35 is ready for separate owner installation approval; physical acceptance remains pending.
