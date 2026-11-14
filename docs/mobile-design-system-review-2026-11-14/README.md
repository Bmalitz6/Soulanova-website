# Soulanova premium design system — November 14, 2026

Open [the review index](index.html). Baseline `d7057177ee295f30b11833e584c7cdc121c6ff26`. Isolated branch `codex/session3-soulgolf-clean-host-2026-11-13`.

## Implemented

`mobile-app/design/tokens.ts` centralizes canvas/surface/ink/teal/mist, spacing, radii, touch sizes and type hierarchy. `design/styles.ts` applies explicit presentation roles without mutating input styles or globally replacing state/error colors. `design/ProgramHero.tsx` provides reusable abstract headers and concise status pills. Existing imports are reused; no new dependency, font download, animation, startup delay or network operation.

Thirteen existing screens adopt shared roles: Strength library/guided session, Stretch, Meditation, Tai Chi, SoulWalk, Freestyle, SoulSafe, Dashboard, Dashboard settings, Member Account, Notifications and SoulFuel. `protected-behavior-and-assets.json` confirms their functional prefixes (handlers, hooks, storage, playback and auth code) are byte-identical after removing the presentation import. The Day selector now wraps 44pt targets. Selected/disabled/danger controls and dark media surfaces keep their existing state styles. Input text 16pt and stronger control-border contrast are shared. Text scales natively; no scaling caps added. The Watch uses SF Symbols, a shared button palette, selected-mode treatment and ScaledMetric labels.

Chair Yoga uses an abstract branded hero rather than an unverified Miriam portrait. The selected worktree provides no verified intended-use/identity evidence for a Miriam photograph; generic Yoga imagery was not relabeled as her. All 36 original definitions,12 per level, exact 12 movement sequences and 2/3/4 loop counts are unchanged. Playback, narration, private-media and entitlement gates remain unavailable. Expanded lists are richer but preserve order and actions.

The approved Home/wordmark/hero/tagline/Golf card remain visually unchanged: before/after PNG files match exactly at 320/390/440pt. Health hooks/rings, catalog files, media references, GPS lease, Watch payload/communication and workout engine remain unchanged. All 18 runtime Otterkill raster/geometry pairs are byte-identical. Golf theme/Bag consume the shared design language through a reversible host presentation adaptation; the map-first layout, one-tap entry, source classification and session-only Bag behavior remain intact.

## Course imagery decision

[The separate three-hole proposal](course-graphics-proposal/index.html) renders exact source polygons with restrained colors and decorative paper grain. No new features, survey accuracy or elevation are invented. Unclassified areas are not labeled rough; hole 13 has no supplied fairway and none is manufactured. This is a source-clarity option, not a realistic-aerial solution. Runtime map assets have not been replaced.

Local bundled premium photography is decorative, not a georeferenced Otterkill aerial. The committed MOBILE-HANDOFF image-frame interface supports a future authorized image but supplies no verified real image frame here. Required remaining evidence: specific imagery rights/commercial mobile display/attribution/overlay/tester scope; exact course/hole/immutable image ID/CRS and extent/alignment/capture information; authorized expiry/delivery/retention and any separately permitted downloads; source/account teardown; field acceptance before yardage/green-target claims. Existing STRACKA tester authorization is not reopened or treated as an aerial-image entitlement. No provider contacted/requested, credits spent, new license inferred or data cached.

## Screenshot and validation limits

131 browser captures: source JSX rendered through a local HTML/CSS adapter; 131 includes a separate course-proposal page.65 after iPhone cases cover21 screen states at 320×568,390×844,440×956 plus 135% text stress for Yoga/settings. No horizontal page overflow; wordmark fits. Both expanded Progress and Chair Yoga use their actual source handlers. Native fonts/keyboard/scroll gestures/VoiceOver/safe areas still need device acceptance. Existing SafeAreaView/keyboard avoidance and platform insets are retained; browser inset simulation is approximate.

13 Watch captures compile actual SwiftUI view definitions into a temporary unsigned local macOS screenshot renderer. Native watchOS source also passes complete Development/Release SDK typechecking. Neither is a signed iPhone/Watch build or physical acceptance. System chrome/platform button differences remain. Hole 7 / 100 yd is an explicit SYNTHETIC fixture; active timer 02:17 is a display fixture with all real metrics missing. No workout, HealthKit record or member data was created. Missing/stale/disconnected data still cannot display a distance. Current contract does not provide verified par or front/center/back; none is invented.

Program preview effects, network, storage, media, GPS, permissions and notifications are disabled. The Notifications fixture sets only its source `loaded` state to show default preferences; permission remains undetermined. No reminder is enabled. Account uses a literal Preview member label or empty sign-in form, not a real session. Dashboard metrics stay unavailable. Existing goals are source defaults, not fabricated readings or cloud claims. Source previews and mocks are not authentication/RLS proofs.

Assets: existing approved program imagery and Clubhouse hero are reused. No media file changed. `wellness-photo-existing.jpg` is decoded from the earlier local approved preview cache for the unchanged Home photo; no new download. HTML references existing repository media and installed Ionicons, avoiding large duplicate source assets. PNG/index review works without npm dependencies.

## Reproduce and acceptance

From repository root: `node mobile-app/scripts/preview-design-system.mjs` and `python3 mobile-app/scripts/preview-watch-design-system.py`. Only separate temporary Chrome/macOS-renderer processes are started; no Metro service is touched. Run mobile tests from `mobile-app`.

Before another physical install: owner reviews this gallery and the course-graphics proposal separately; authorize a new combined Development build/install explicitly. Then verify native Dynamic Type/VoiceOver/safe areas, all program routes, approved media controls, Yoga discovery/no playback,18 holes / Bag 14 controls, owner-gate/account switching, Watch buttons/Music/active SoulWalk priority and stale/disconnect/logout safeguards. No current physical PASS is inferred from old acceptance.

No Production/TestFlight/public deployment, native device build/install, service restart, STRACKA request/spending, paid imagery, migrations/billing, certificate/entitlement modification, push/merge or other-worktree change.
