# Session 3 SoulGolf Beta package — host handoff

## Scope and evidence

Independent branch `codex/session3-soulgolf-mobile-beta-2026-11-13`, continued from `0049f16e7637ce3dc62f6c83d56909542d5265c2`. No host navigation, App.tsx, package dependencies, native files or media changed. This is an unmounted integration package, not an installed or physically tested mobile feature.

Canonical frontend reference remains Session 4 commit `bcb9af4f84120fac373d22f87cf17fcbd0660ee6`. Cache handoff `4c7f6ead5f232f240d7bae4777ca3dd8ad78a85c` was read from committed files, not copied from its active worktree. These are separate version pins. Session 4's canonical native injectable UI/client export is still required; its current course component constructs its own client. Do not copy its standalone app or reimplement its domain logic.

## Prepared interface

Import from `mobile-app/soulgolf/index.ts`:
- `SoulGolfBetaEntry` / `SoulGolfBetaNavigator`: private Beta entry, Course Explorer, My Golf Bag, GPS, Back, selected synthetic-course summary and accessible status text.
- `createGolfAuthBoundary`: verified existing non-anonymous member, bounded server verification, invalidation on logout/account change.
- `createSoulGolfMemberStorage`: namespaced allowlisted bag/round storage, verification around operations and readback. Browser/device-local storage is not encrypted cloud storage. Never migrate global legacy records silently.
- `createGolfDiscoveryAdapter`: bounded private discovery query allowlist, no member identity or implicit location forwarded; no maps, paid downloads or persistence.
- `createGolfPermissionAdapter`: explicit-action permission request, denial/settings-required handling, request deduplication and rejection of late results after logout/disposal.
- `createGolfGPSAdapter`: canonical controller plus host exclusive location lease; stop/release on blur, background, logout, disposal. No background tracking or automatic resume.
- `createGolfNavigation`: package-local view stack, verified transitions, synthetic-only course selection, expiring in-memory selection and transient-state reset. This is not a replacement host router.

## Assembly after both handoffs

1. Obtain Session 1's clean committed accepted mobile checkpoint with completed programs, package/lock/native configuration, auth events, route extension point and location ownership interface. Current committed checkpoint `5370208f6b42ec266f9e362138ec0e20efa318c3` omits newer completed screens; active worktree changes must not be incorporated. Follow host Expo Router policy when its safe baseline is available; do not migrate routing here.
2. Obtain Session 4's canonical native component/client injection export and explicit version mapping. Bind it using `bindCanonicalSoulGolf`; do not force a mismatched pin. Inject canonical Course Explorer, bag and GPS renderers through `SoulGolfRenderers`. A synthetic client/fixtures are the only enabled course source for this milestone.
3. Construct a fresh boundary/controller/storage instance for the immutable verified member ID. Pass Supabase `getUser` through the existing authorized client; never embed STRACKA credentials. On sign-out or changed identity call `authChanged`, dispose the old navigation/lifecycle and clear canonical transient state before constructing the next member instance. Bag/round namespaces remain independent; do not delete another member's saved records.
4. Map permission `current/request` to the host foreground location API only after explicit GPS action. Connect route focus and AppState foreground to `controller.visibility`. Inject the shared exclusive location lease so SoulWalk and SoulGolf cannot watch simultaneously. Call `controller.verify()` before enabling entry choices. Dispose subscriptions, timers and watchers on exit. Renderer hooks belong inside actual components returned by the render functions.
5. Register one private Beta host route only after integration review. No public routes, entitlement changes, anonymous writes, new backend or native dependency changes are included here.

## Session 4 cache restrictions — received, not a missing handoff

No STRACKA course-data persistence, normalization cache or replay on Soulanova servers/platform. `/course` remains unavailable and `/pilot` retired. Any future authorized free bridge search must be request-memory-only and no-store at every hop, with backend-only credentials and immutable credit accounting. Real downloads, maps, licensed device caching and retention remain disabled. The synthetic harness's 30-day value is not provider retention approval; the package's ten-minute UI freshness ceiling grants no retention rights. Logout/account switch clears transient licensed UI. Future licensed cache keys/ciphertext require explicit cleanup rules before another member. No provider request or live policy check was performed in this milestone.

## Validation and acceptance boundary

Synthetic tests cover entry/navigation/back, member verification, member namespaces, account switching/logout, late requests, synthetic course expiry, GPS permission denial/settings, focus/background, exclusive lease and cleanup. TypeScript and package lint are required. Full-host lint is reported separately because unrelated inherited issues are not remediated here. Prior Strength 60/61 baseline test issue was a historical provenance filename versus actual Metro alias mismatch; the previous commit corrected the test to validate actual packaged assets and hashes without changing media.

Before iPhone/Android acceptance, authorize a signed development/Beta build from the integrated clean host. On each platform check small-screen layout, large text, VoiceOver/TalkBack, touch targets, Back, permission denial/settings, background/foreground and SoulWalk/Golf location exclusivity. Use synthetic courses only. Verify member A/B bag isolation, logout while permission/search is pending and no prior-member view on return. These physical, OS-permission and canonical-renderer checks are NOT TESTED by synthetic React element tests. No Metro, cloud build, install or provider request was started.

## Exact installation dependencies

- Session 1: accepted clean committed host with completed Yoga/Chair Yoga and other programs, auth/routing/location interfaces.
- Session 4: injectable canonical native UI/client export compatible with the committed cache handoff (cache documentation already received).
- Then owner-authorized signed Beta build/install plus physical iPhone/Android acceptance. Real STRACKA access is a separate future approval and is not necessary for a synthetic-only Beta install.

## Next-phase update — committed native components imported

Session 4 supplied commit `66154b64e78fe8c30e1a1150c6a260131436fd00` during this phase. Imported the committed dependency closure for CourseGroupDemo, ProviderVector, Bag and COURSE_EXPLORER_CONTRACT into `mobile-app/soulgolf/canonical/`. Public package exports now expose SoulGolfSyntheticCourseExplorer, SoulGolfProviderHoleMap and SoulGolfCanonicalBag. This supersedes the earlier statement that these renderer exports were unavailable; a fully injectable live-provider route/client remains separate and is not required for a synthetic-only Beta.

`SOURCE_MANIFEST.json` records source and integrated SHA-256 for every included file. Domain logic and demo are unchanged; Bag and ProviderHoleMap import extracted canonical SectionHeading/StatusPanel through HostPresentation instead of pulling unrelated whole-screen UI and assets. The unused Otterkill offline promotion, map and decorative artwork graph were excluded. No real course downloads, caching, credentials, storage ownership, HTTP client or location watcher were imported. The demo bag is session-only and simulated GPS is explicitly fictional. When mounted later, remount canonical demo and bag components using a verified member-scoped React key and clear them on logout/account change; inject member-scoped storage only into the real Bag onSave seam. Never use a global fixture session as member persistence.

Validation: 98/98 automated tests pass, TypeScript passes. Three new tests verify source/integrated hashes, no provider/storage/location ownership, eighteen fictional holes and rejection of foreign-hole geometry. Both original committed-host iOS/Android exports and a separate scratch harness bundling all SoulGolf package exports pass. Exports used EXPO_OFFLINE and no telemetry, no Metro development server, native build, install or provider request. Scratch harness/output live only under this candidate's .git. Successful bundle exports do not establish device acceptance or host wiring.

Lint: Session 3 adapters/tests pass. Imported canonical components report two errors (CourseGroupDemo render-time Date.now; ProviderHoleMap synchronous setState inside effect) and three style warnings under this host's Expo flat preset. Do not suppress these or claim full package lint passed. Coordinate a committed source correction before mounting; no active Session 4 source was edited. Previously reported unrelated host lint issues remain outside this scope.

Session 1 committed `077b54e` is newer, but its Yoga/Chair Yoga implementation is explicitly documented as uncommitted; its tree still lacks Dashboard, Yoga, ChairYoga, SoulStretch, Meditation and TaiChi screens. It is not a safe completed host baseline. No files from that active checkout were copied. Remaining physical-iPhone dependencies: safe Session 1 committed integrated host plus route/auth/location handoff; resolve imported lint errors; integrate and validate a private synthetic Beta route; authorize a signed development/Beta build/install; then perform physical permissions, GPS lifecycle, accessibility and two-member acceptance. Real STRACKA licensing/device-retention approvals remain separate gates and are not required to install synthetic-only Beta.

## Owner-approved Programs order — 2026-11-13

Required main Programs order: **SoulGolf, SoulWalk, then every remaining program in its current relative order**. This is prepared, not mounted. Import `SOULGOLF_PROGRAM_ENTRY` and `prepareSoulGolfProgramOrder` from the existing package. Construct one SoulGolf card using the safe host checkpoint's existing card type/component, apply title `SoulGolf`, visible `Beta` badge and the existing icon system's `golf-outline` glyph, and bind only the guarded private Beta route. Apply the same metadata if a SoulGolf card already exists; the order function intentionally retains its original card/artwork/callback object. No new route or imagery was invented.

Call `prepareSoulGolfProgramOrder(existingPrograms, soulGolfCard, card => card.title)` (adapt accessor to the committed host model). It returns a new array without mutating source cards, places SoulGolf first and SoulWalk second, preserves other cards and callbacks by reference and retains existing SoulGolf rather than duplicating it. Missing/duplicate SoulWalk or duplicate SoulGolf is an integration error, not a reason to invent a destination. Keep synthetic-only course/data gates independent of this presentation metadata. Host card rendering must visibly show the Beta badge and golf glyph; no active host card has been rendered or installed in this milestone.

Validation: 102/102 full mobile automated tests pass, TypeScript passes, changed ordering/export/test files lint passes. Four new synthetic tests cover owner order, original artwork/callback preservation, idempotence/duplicate prevention, invalid host lists and exact name/Beta/icon metadata. Existing navigation/auth/GPS/account-isolation regression tests remain green. No physical or host-mounted navigation claim. Prior imported canonical lint findings remain pending, unchanged. Session 1 safe committed complete host and final private-route integration remain required before device build/acceptance. No push, merge, deployment, provider call, native build or active worktree change.

## Final corrected import milestone

Source `b48d73e60bfb1ab35c02952176c64de209ca59a7` supersedes imported 66154b64. Stable core/synthetic exports imported and source hashes verified. Previous two React lint errors resolved; one style warning remains. 104/104 tests, TypeScript and both host/package iOS/Android exports pass. Latest disposition, integration instructions and physical acceptance plan are in `SOULGOLF_FINAL_MOBILE_HANDOFF_2026-11-13.md`. Still unmounted pending safe Session 1 committed host; the reusable Session 4 component handoff is complete.
