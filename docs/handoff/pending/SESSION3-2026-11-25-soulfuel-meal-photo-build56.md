# Session 3 — SoulFuel meal-photo Build 55 audit and Build 56 candidate

Date: 2026-11-25

## Build 55 audit

- Read-only CoreDevice query confirms the physical iPhone 18 Pro Max has `com.soulanova.wellness` version 1.0.0, Build 55, with its container accessible. No install or launch action was performed.
- Exact archive inspected: `/private/tmp/Soulanova-OwnerField-SoulGolf-DirectCacheV3-Build55-583abaf.xcarchive`; source `583abafd7b2148f52eb35f541a1689c473c7f839`.
- Build 55 feature-manifest SHA-256: `ff1563d56b46b2954650e0260d69632600e9c40e9fe6ea5c78ffdc8d6d16401d`.
- Strict deep codesign verification passed for iPhone and embedded Watch. Bundle IDs/builds: `com.soulanova.wellness`/55 and `com.soulanova.wellness.watchkitapp`/55.
- Build 55 bundle includes the meal-photo route, consent/retention disclosure, uncertain-result editor, manual fallback, and response contract. Its source hardcodes `SOULFUEL_MEAL_SCAN_ENABLED = false`; Analyze is disabled and `recognizeMealPhoto` exits before Supabase invocation.
- Request path is `recognizeMealPhoto(owner, requestId, mealPhotoMimeType, mealPhotoBase64, true)` after checked consent. Input validator emits only `requestId`, `imageMimeType`, `imageBase64`, `processingConsent: true`; image size/type and request ID are bounded. Client verifies authenticated member before `supabase.functions.invoke('soulfuel-meal-recognition', {body: input})`.
- Response validator accepts `estimated` and `uncertain`, validates `foods` and `uncertainFoods`, nullable nutrients, USDA match/source/record ID/data type/per-100g basis, and rejects invalid/missing provenance. UI allows food-name/portion editing and requires explicit confirmation before diary save. Missing nutrition stays null; uncertain items can be edited/searched manually.

## Development function read-only check

- Authenticated `supabase functions list --project-ref rhkaerduobytsmezllpe` reports `soulfuel-meal-recognition` ACTIVE v1, `verify_jwt: true`.
- Supabase CLI target metadata says environment `unverified`. Function listing does not verify hosted secret presence, `SOULFUEL_MEAL_SCAN_ENABLED`, model, budget values, or effective daily scan limit. Session 4's prior readiness handoff reports those configuration values were not independently verified and that the one-scan limit is not established. No function invocation or provider call was made.

## Build 56 implementation and archive

- Commit `bcae9fd6487cda103603beb77b10383cb50190d5`: added an explicit owner-field-only Development recognition opt-in. Runtime requires all of: `EXPO_PUBLIC_SOULFUEL_MEAL_SCAN_ENABLED=true`, owner-field marker true, exact Development Supabase URL, exact Development project ref. Production/missing/mismatched config returns false. Existing consent, member authentication, validation, uncertainty/USDA handling and confirm-before-save are unchanged.
- Commit `18d55b9fe3be85584b5b623eb40191c1cddd9e64`: Build 56 gate is recorded in the signed iPhone Info.plist and checked by archive postflight against the explicit owner-field opt-in; default wrapper setting is disabled. Build 55 V3 direct-cache Development setting remains enabled, licensed V2 Watch transfer remains disabled.
- Signed Development archive: `/private/tmp/Soulanova-OwnerField-SoulFuel-MealRecognition-Build56-18d55b9.xcarchive`.
- Feature manifest: `/private/tmp/Soulanova-OwnerField-SoulFuel-MealRecognition-Build56-18d55b9-feature-manifest.json`, SHA-256 `994de9250d7fc354e0df1819fe67a53a85d63750e77546c353abeaee666d5aea`.
- Both iPhone and Watch are version 1.0.0/build 56, signed by Development team `3TYC2X852W`; strict deep codesign verification passed. Both targets' entitlements are identical to Build 55. Embedded bundle contains Scan My Meal, Analyze meal photo, explicit consent/retention text, uncertain editor and manual fallback. Signed Info.plist marks meal recognition `development-enabled` for this owner-field Development candidate. Production remains fail-closed by exact Development project and owner-field checks.
- Focused SoulFuel/build-config tests 33/33 passed; full mobile suite 1060/1060 passed; TypeScript, Expo lint and `git diff --check` passed. Xcode archive and owner-field postflight passed. Existing Xcode/Swift warnings were nonfatal.
- Two earlier Build 56 archives were superseded after postflight found Release stripped the attempted JavaScript UI marker. The final candidate uses signed app metadata for gate verification. Do not install the earlier `bcae9fd` or `d568b42-attempt2` archives.

## State and next gate

- Build 55 remains installed; Build 56 has **not** been installed.
- The candidate's Analyze button is enabled only for the explicit owner-field Development configuration. No photo request, function invocation, backend configuration change, deployment, or Production change occurred.
- The Development function is deployed/active but its runtime feature flag and required secrets/budget configuration remain unverified. Until that read-only verification is complete and the owner separately authorizes installation and one paid request, do not install Build 56 or tap Analyze.
