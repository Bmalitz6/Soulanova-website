# SESSION 3 — 2026-11-24 — SoulFuel corrections, phone scoring and Stony Ford foreground recovery (Build 38)

- **Worktree / branch:** `/Users/bob/Documents/Soulanova/Soulanova-Session3-Outline-Interruption-Review-2026-11-18`, `codex/session3-outline-interruption-review-2026-11-18`.
- **Implementation commit:** `6bcea40a226f858745f923d30c2608daff549ef0`.
- **Archive:** `/private/tmp/Soulanova-OwnerField-SoulFuel-SoulGolf-Build38-6bcea40.xcarchive`.
- **Artifact manifest:** `/private/tmp/Soulanova-OwnerField-SoulFuel-SoulGolf-Build38-artifact-manifest.json`; SHA-256 `fe74807f705e25b1ae26a8b69ddbaf73ff620b5628c56c0ba9d13e40f284730b`.
- **Build log:** `/private/tmp/Soulanova-OwnerField-SoulFuel-SoulGolf-Build38-xcodebuild.log`.

## Implementation

### SoulGolf cache and foreground restoration

The confirmed app-switch defect was in the host-owned delivered-course receipt: `background()` discarded its sole in-memory snapshot. The correction now hides the receipt during backgrounding, retains the same authenticated in-memory course selection and selected hole, and restores it only after foreground member/session and owner-preview gates pass. Its original authorization expiry is unchanged; expiry, account/device/auth changes, end round, or leaving the host still clear it. No receipt is serialized to unprotected storage.

The existing `withDeviceCourseCache` path remains authoritative for Stony Ford source data: it opens the encrypted native cache, binds the authenticated member/device, and renews a cached map only from a newly verified cache frame with matching source identity, original fetch time and cache expiration. It preserves the selected tee/hole; a cache miss or failed authorization does not initiate provider acquisition. Focused tests verified Stony Ford 18-hole mapping, foreground restore, selected tee/hole, original expiration, wrong-member rejection, expiry, cache miss and zero provider searches.

### iPhone-only scoring and existing round-sync contract

Phone scoring was already implemented in the current source and is included unchanged except for a regression assertion confirming manual score persistence does not require Watch connectivity. It supports 9/18 holes, per-hole strokes/putts/ordered putt distances/penalties/sand/fairway, correction, save-and-next, totals, completion and local recovery. Verified course rounds use the existing `soulgolf-round-sync` Development API: authenticated GET history; POST score events with stable round/event IDs, stable sequences, verified selection, current hole and expected revision; a `ROUND_REVISION_CONFLICT` triggers one authenticated `action:get` readback and one retry with the same event IDs/sequences and reconciled revision. Server-confirmed acknowledgements alone advance synced state. Unverified manual rounds remain encrypted/account-scoped on device and are not sent because they have no verified course selection. No second backend was created.

Source/unit evidence is **not** a live server acceptance: no authenticated real round save/readback, account A/B test, forced-offline physical test, or physical Stony Ford resume test was performed in this milestone.

### SoulFuel

Ported the owner-approved Session 1 `139f4d4fd6341c15b1eb3c75487dba54dd9bd6cd` correction into the integrated Session 3 app without cherry-picking the sibling history. Mobile barcode results require exact USDA GTIN match while preserving UPC/EAN normalization; exact miss exposes product-name search and a manual package-label form; serving calories fall back to clearly labeled USDA kcal/100 g; editable grams scale only provided per-100 g nutrients; missing values remain unavailable; inactive Open Food Facts warnings are omitted. The provisional FoodScore method ID and member diary compatibility are unchanged. Automatic photo recognition remains off, and selected photos are not sent for recognition.

Session 1's subsequent commit `81813e7a4182caa2ea7e4338e2b76a1f16ffac29` arrived after the integrated source snapshot and is **not** claimed as included in Build 38; it remains a separate integration item.

## Validation and archive

- Focused cache/course, phone scoring, round-sync, owner-field and Watch navigation: **41/41 PASS**.
- Focused SoulFuel + Stony Ford + phone scorecard + Watch receiver regressions: **59/59 PASS**.
- Full mobile Node test suite: **953/953 PASS**.
- TypeScript `npx tsc --noEmit`: PASS; Expo lint `npx expo lint`: PASS; owner Development preflight: PASS; `git diff --check`: PASS.
- Xcode Development Release archive: **ARCHIVE SUCCEEDED**. Postflight confirms required Development Supabase public configuration is embedded without disclosing values and Watch receiver source metadata equals `6bcea40…`.
- iPhone `com.soulanova.wellness` Build 38 and embedded Watch `com.soulanova.wellness.watchkitapp` Build 38. Both signature verifications pass under the existing team `3TYC2X852W`; iPhone and Watch entitlements match Build 37. Watch extension is embedded. Camera/photo-library usage descriptions are present; compiled bundle contains the approved manual fallback/scaling and phone manual-round UI markers. The fictional Watch card label explicitly says it is not licensed data or live GPS. `SoulGolfDerivedWatchEnabled=NO`; licensed STRACKA transfer remains disabled.
- SHA-256: JS bundle `fa070b4c984e475cc8209a9363bd5bed8b724a5255935467c801104a3cf51701`; iPhone executable `628c68a79a003db828260d60cc33bc70f75d43d4f4a57ec8aa3c1c9dd6c41db5`; Watch executable `b0ba6c84055783eeb6238e197dab254c20fb1b7c7c58e228628c38e293b1f400`; iPhone Info.plist `6741d39469067379e7ed31b949ac3014ec7a4b9a2a2ddf845c3858121cc246d4`; Watch Info.plist `a79978719c980d65e0ca8ff51804df0bc8f7a4a2b25fd993089e28f912dc52f9`.
- Nonfatal Xcode warnings: upstream script phases run without output declarations; existing React Native/Expo Swift concurrency warnings. No compile or signing failure.

## Physical acceptance and limits

Build 38 is **NOT INSTALLED**. Build 37 remains the last reported physical candidate; no in-place update, app-container change, account change, pairing reset, cache clear, provider request, credits, backend deployment, or Production change occurred. The owner has not physically verified the corrected Stony Ford foreground/tee/hole restoration, iPhone-only score/save/readback, or SoulFuel fallback/scaling. Development server persistence and member isolation remain pending real authenticated tests. Existing pairing, Watch scorecard retention and source authorization are preserved in the candidate; licensed Watch transfer stays off.

## Next action

Owner-approved in-place installation is required for physical acceptance. Then: authenticate as the owner; select cached Stony Ford and a tee/hole, background/foreground the app, and verify all authorized details and original expiry behavior; test an iPhone-only verified 9/18-hole round with save/next/edit/restart, observe accurate sync states and server history readback; separately test SoulFuel manual fallback/grams using an already available fixture/cache (do not repeat known failed lookup or invoke a provider unless separately authorized). No provider calls, backend changes, STRACKA requests/credits, licensed Watch transfers, Production actions, or installation are authorized by this milestone.

## Canonical handoff

Canonical master was reconciled under the shared nonblocking `fcntl.flock(LOCK_EX|LOCK_NB)` protocol. The append-only record and receipt are referenced from the canonical master. No unrelated source files were staged in the implementation commit.
