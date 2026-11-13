# First private iPhone + paired Watch Development Beta

Accepted mount: `b03d27add7bd6080fa351a2b73f067784d289f50`. Current owner target: **December 21, 2026**, subject to release gates. This is an execution checklist, not authorization to build, install, start Metro or distribute.

## Prepared / still required

- Existing Development profile: `eas.json` → `development`, internal Development client, `mobileapp` scheme, Debug, physical iPhone. Release/TestFlight JavaScript keeps Golf disabled; do not substitute the `preview` or `production` profile.
- Approved Session 1 package/lock fixes are unchanged and hash-match `05eb704` (SDK patch source `c14d2f9`). CocoaPods lock refreshed to match them; installed `Pods/Manifest.lock` matches. Generated Pods remain ignored, reproducible via `cd mobile-app/ios && pod install`. No signing settings, bundle IDs, Watch target, companion link or embed semantics changed.
- Xcode27.2; iPhone deployment minimum16.4; Watch minimum27.0. Paired phone/Watch OS27.2 records observed. Session 1 confirmed matching existing Development identity/profiles, device registration and both HealthKit entitlements. No native compilation or signing was exercised; owner must select the intended physical pair privately and unlock/trust devices/enable Developer Mode if required.
- **Owner configuration NOT verified.** Ignored `.env.development.local` exists with mode0600, blank connection/identity values and Golf OFF. Do not build against Production or guess/copy an unverified UUID.

## Owner-local setup, before opening Golf

In the existing Development Supabase dashboard verify the existing owner's Auth record. Enter its UUID **directly into the local file**, not ChatGPT or the handoff. Use the approved Development project's URL and publishable key in their existing template fields; never a service-role/private key. Set the corresponding Development project reference, owner UUID and private preview flag locally. Preserve mode0600 and keep the file ignored.

The three Golf settings are `EXPO_PUBLIC_SOULGOLF_DEVELOPMENT_PROJECT_REF`, `EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID`, and `EXPO_PUBLIC_SOULGOLF_OWNER_PREVIEW`. Enable the last only after verifying the first two locally. Leave test writes and other program preview settings unchanged/off unless separately approved. No credentials/UUIDs should be included in screenshots, commands, messages or receipts. The app independently checks Development runtime/project and verifies the nonanonymous owner with the existing client before entry.

## After separate build/install authorization only

1. Confirm the candidate Git commit against the latest canonical handoff and check `git status`. Confirm `Podfile.lock` equals local `Pods/Manifest.lock`; on another checkout run `pod install` first, inspect differences, and stop on unexpected native changes. No `expo prebuild --clean` or recreation of Watch targets.
2. Open `mobile-app/ios/mobileapp.xcworkspace` in Xcode. Use **mobileapp / Debug / the owner's physical iPhone**. Confirm existing automatic Development signing for phone and embedded Watch targets, companion ID, HealthKit and matching profiles. If signing/device/profile changes are requested, stop for owner review; do not rotate credentials or register devices automatically. The workspace supports `mobileapp` and `SoulwalkWatch` schemes.
3. Under the granted authorization, build and Run on that iPhone. This is the first actual native compatibility/signing gate, not implied by JS exports or Doctor. Preserve the last known-good installed build reference. Record successful compile/install without identifiers or credentials.
4. Verify the embedded SoulwalkWatch companion appears in the paired iPhone's Watch app. If automatic app installation is off, install it from Available Apps. If missing/incompatible, stop; do not recreate it. A direct `SoulwalkWatch` scheme Run to the intended Ultra3 is allowed only if the same owner authorization explicitly includes Watch build/install. Verify it opens and retains existing HealthKit/phone connection behavior; Golf adds no new Watch functionality.
5. Only when separately authorized, from this candidate's `mobile-app/` start a **new dedicated** endpoint on an approved unused port, e.g. `npx expo start --dev-client --lan --port 8083`. Recheck the port before starting. Leave existing Metro processes/ports8081/8082 untouched. Owner opens this candidate's QR/Development-client entry on the same LAN; no public deployment or copied private bundle URL is needed.
6. Owner completes normal Development-member sign-in directly on the device. Do not create/reset an account or capture passwords/codes/cookies. Confirm Golf Beta first, SoulWalk second, other order unchanged, Chair Yoga under Yoga. Owner entry opens; another member's entry stays disabled. Production builds/projects must stay denied.
7. Check all18 fictional North holes/tees, map controls and labelled simulated GPS; Back returns correctly. Check demo Bag editing/confirmation and its explicit screen-session-only behavior; reload may reset it, not a persistence failure or cloud-save promise. Live Golf GPS, OS location prompts, STRACKA and real yardages stay off.
8. Exit, sign out, sign in as a separately approved existing second member and confirm no prior owner's Golf view/data. Return as owner and verify the same identity gate and fresh transient state. Confirm no unexpected native Golf watcher. Check existing SoulWalk/Watch connection and normal foreground/background handling; any new workout/HealthKit record or cloud save requires explicit owner confirmation, not an automatic QA walk.
9. Record actual PASS/FAIL/NOT TESTED for native install, Watch embedding, login/logout, order/Back, demo controls, account isolation, interruption/reload and existing-program regression. No public release until remaining privacy, rights and physical gates pass.

The EAS Development profile is available if later chosen, but a cloud EAS build may require separate account, credential, multi-target and resource authorization. Do not switch to that path silently. Expo reference: https://docs.expo.dev/develop/development-builds/create-a-build/ and https://docs.expo.dev/build-reference/app-extensions/.

## Preview V2 remains separate

Session 4's committed V2 is `3a99c10c9476c5526a7c19dbc894f44d6a062875` / handoff `803d6adb6fc3ea9a49caa99c023b002c9174c98b`. Current mounted source remains b48; no V2 refinements copied. Subsequent isolated review must keep virtual preview origins distinct from actual fixes, release Golf lease on Preview, and require a fresh permitted fix on Live. Importing V2 does not enable real course data, licensed caching, paid requests or live GPS.
