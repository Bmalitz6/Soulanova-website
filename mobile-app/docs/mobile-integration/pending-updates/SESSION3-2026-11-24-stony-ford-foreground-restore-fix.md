# Session 3 — Stony Ford background/foreground course restoration fix

Timestamp: 2026-11-24 UTC
Worktree: `/Users/bob/Documents/Soulanova/Soulanova-Session3-Outline-Interruption-Review-2026-11-18`
Branch: `codex/session3-outline-interruption-review-2026-11-18`

## Owner-reported regression

After switching away from Soulanova and returning, the Stony Ford course remains selected but its STRACKA-enriched tee/hole details disappear; closing and reopening SoulGolf restores them. This is owner-reported physical evidence; it was not recreated on-device in this run.

## Confirmed source cause

`MemberCoursesScreen` handled `AppState === 'background'` by calling `flow.background()`. That path disposed the visible map and called `CourseGeometryGateway.clear()`, discarding the open member/course view and its selected hole/tee context. On foreground, the screen called `flow.visibility('active')`, which only changes the visibility state and cannot recreate the disposed map. Reopening SoulGolf creates a new flow and causes the existing authorized native cache lookup, explaining why reopening restored the display.

## Correction

The course screen now routes both `background` and `inactive` through `flow.visibility('inactive')`, then routes `active` through `flow.visibility('active')`. The existing owner-field cache gateway hides the view while inactive, clears the decoded RAM projection, and on foreground obtains a fresh authenticated native cache frame. It revalidates the existing member/device/course binding, original source fetch/cache expiry and current authorization, then renews the same view with the same selected tee/hole. This path performs no provider or STRACKA acquisition and fails closed if authorization/cache access is no longer valid. Explicit course exit, logout, expiry and disposal still clear the view as before.

Changed source: `mobile-app/soulgolf/memberCourses/MemberCoursesScreen.tsx`. Build 35 archive and installed Build 35 binaries were not modified; this source correction requires a separately approved future Development build/install for physical verification.

## Validation

- Cache integration and complete-course suites: **56/56 PASS**.
- Regression specifically verifies background → foreground restores the same Stony Ford map, selected tee and hole, performs a fresh authenticated cache open, and makes no provider/course-acquisition call.
- Source assertion verifies the UI lifecycle routes background to reversible visibility rather than destructive `flow.background()`.
- TypeScript, Expo lint, and `git diff --check`: **PASS**.
- No provider request, credit, deployment, Production change, app install, pairing reset or data clearing occurred.

## Build 35 physical state and remaining acceptance

Build 35 is installed in place on iPhone 18 Pro Max and Watch Ultra 3 (CoreDevice reports both Build 35). The iPhone was locked when CoreDevice launch was attempted, so existing login, Stony Ford course/pairing continuity and the fictional Watch scorecard display were not physically confirmed. No synthetic scorecard send was made in this run. The owner must unlock the phone, verify the existing account/course/pairing, then perform the one approved synthetic 18-hole send. The foreground restoration correction separately requires a new owner-approved Development update before physical verification.
