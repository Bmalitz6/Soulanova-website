# Final isolated SoulGolf mobile import handoff

## Disposition

The reusable synthetic Beta package is technically ready for integration review against a safe committed host. It remains UNMOUNTED and is not approved for installation, public access or real provider data. Source milestone: Session 4 `b48d73e60bfb1ab35c02952176c64de209ca59a7`, branch `integration/stracka-course-explorer`. This supersedes the prior two imported lint errors and pending reusable-export blocker. No source worktree edits or unfinished files were imported.

Session 3 branch: `codex/session3-soulgolf-mobile-beta-2026-11-13`. Import continued from `ad89b985a150503024ad42c3db2f28444228a8b2`. Session 4's 459-test report is upstream evidence, not rerun here. Our independently run suite is 104 tests.

## What is imported

Reviewed upstream MOBILE-HANDOFF.md, manifest and validation receipt are preserved under `mobile-app/soulgolf/canonical/`. All 32 upstream manifest hashes and byte lengths were checked against exact Git blobs. Twenty-two source files plus one presentation extraction are included. SOURCE_MANIFEST.json records original and integrated SHA-256, exclusions and explicit two-import adapters. No domain, map, GPS or expiry logic was changed. SectionHeading/StatusPanel are extracted verbatim from canonical presentation modules to avoid unrelated real-course promotion, decorative assets and map dependencies.

The stable core is `canonical/src/integration/courseExplorer.ts`; synthetic entry is `courseExplorerSynthetic.ts`. Root package exports existing aliases SoulGolfProviderHoleMap, SoulGolfSyntheticCourseExplorer, SoulGolfCanonicalBag and named ProviderHoleMapProps/ReferenceMarker types. Fixtures remain opt-in and never join genuine member/provider catalogs. The 18-hole fictional North course, two tees, unmapped South course, simulated GPS failure states and memory-only DEMO bag are preserved.

Existing verified-member storage, logout/account switching, late-result rejection, foreground permission and exclusive GPS lease adapters are unchanged. No auth client, HTTP client, location watcher or storage owner exists in the imported component closure. The old SOULGOLF_SOURCE_COMMIT pin belongs to the earlier full application binding contract; do not pass a new stable map export into that legacy binder or change its pin blindly. Use the stable core/synthetic exports for this milestone; any full live route/client binding is a separate reviewed integration.

## Independent validation

- 104/104 mobile automated tests pass; zero failures/skips. Covers ordering, callback/artwork preservation, navigation, member namespaces, logout/account changes, permission races, GPS lifecycle, import integrity, eighteen synthetic holes, simulated GPS failures and foreign geometry rejection.
- TypeScript passes. Installed peers match upstream: Expo58.0.21, React19.3.0, React Native0.88.1, SVG15.16.0, expo-status-bar58.0.4; no upgrades or dependency changes.
- Entire SoulGolf package and tests lint: zero errors, one existing upstream array-style warning at canonical/src/domain/courseLibrary.ts:39. No warning suppression or unrelated host lint remediation. The earlier two canonical React errors are fixed by the pinned source. Known full-host lint debt remains outside this package.
- Both iOS and Android exports pass for (a) original committed host and (b) an isolated scratch harness importing every package export through the stable entrypoints. Offline export only; no development Metro server/native build/install/provider request.
- Unchanged-host bundle filenames remain android index-9bffedb9b515e5bee5e21d45442e5fdf.hbc and ios index-862fa92cadaaa585cc7f1d425c96906d.hbc. The package export proves compilation, not mounted navigation, physical rendering, actual GPS or real authenticated data persistence.

## Host checkpoint and next integration

Latest Session 1-related committed checkpoint inspected: `dc7dcaa` in Chair Yoga isolated checkout; main Build7 committed checkpoint remains `5370208`. Newer commits change handoff documentation, while the completed Dashboard/Yoga/ChairYoga/SoulStretch/Meditation/TaiChi screen implementations remain absent from committed trees. Active worktree files must not be copied. Session 1 must provide a clean accepted complete host checkpoint with route extension point, existing member auth events, matching package/native configuration and exclusive foreground location ownership interface.

At that checkpoint, adapt the existing card model using prepareSoulGolfProgramOrder: **SoulGolf · Beta FIRST; SoulWalk SECOND; every other program in its existing relative order**. Reuse existing cards/artwork/navigation; display golf-outline via the existing icon system and visible Beta. Bind one guarded private route to the existing isolated package, not a second standalone application. Re-run full integrated host tests/lint/typecheck/exports and resolve host-specific blockers before build authorization.

Mount canonical demo and Bag with verified member/session React keys; unmount and clear transient data on logout or account change before another member is rendered. Demo bag stays session-only; real Bag receives only explicit member-scoped onSave. No silent migration/global local-store adoption. The map consumes reviewed normalized data and caller-owned Fix/null, source license and original expiry; it never owns permissions, location or caching. Never renew a real expiry on rendering/cache hit. Keep the imported synthetic screen isolated from real catalogs.

## Physical iPhone/Android plan — not performed

1. After committed host review and owner build authorization, produce a signed private development/Beta build with existing membership behavior; no Production entitlement, provider secrets or public route. Supply installation link/signing instructions from that authorized build.
2. Verify Programs shows SoulGolf Beta, SoulWalk, then unchanged other programs; select Golf and return via Back without disturbing other programs.
3. Use only fictional Explorer: switch North/South, tees, all 18 North holes; confirm unavailable geometry, expiry and yardages are honest. Test map tap/zoom/pan and simulated ready/stale/inaccurate/unavailable GPS. Do not interpret synthetic ready as actual GPS acceptance.
4. Exercise memory-only demo Bag, empty carries, putter exclusion, units and validation. Using approved test members, verify existing member-scoped bag adapter independently; ensure A/B switching/logout clears transient views and never shows another member's bag. No owner data or provider data writes.
5. On a separately wired explicit GPS action, verify OS denial/settings-required/grant, blur/background/logout stop, no late permission restart, and SoulWalk/Golf exclusive ownership. Do not activate real maps or provider requests for this test.
6. Check iPhone/Android small screen/large text, VoiceOver/TalkBack, touch targets, back navigation and app interruptions. Record actual PASS/FAIL/NOT TESTED; compilation does not substitute for these checks.

## Restrictions retained

No server/platform STRACKA course-data cache or persistence, real device cache, licensed downloads, paid requests or credit spend. Backend-only credentials. Real data access, provider authorization, original retention deadline, secure native storage/key lifecycle and live route/client handoff remain separate future gates, not prerequisites for installing synthetic-only Beta. No push, merge, deploy, native install, Production change or other-session modification occurred.

## Final mount preparation milestone

The branch was clean at `e6f8650` with no staged changes. Owner order helper was already committed in `d14f07d`, preserved by later commits and tested; Session 1 checkpoint handoff `8ad8ba3` calling it uncommitted is stale. No duplicate/recovery commit or active-host wiring is required. Its latest host checkpoint remains documentation-only and explicitly NO-GO for mounting.

Resolved final canonical style warning by changing only `Array<9|18>` to `(9|18)[]`. Added independent test proving byte-identical transpiled JavaScript and retained original source hash plus integrated hash/type-only patch record. Domain behavior and original source evidence unchanged. Current results supersede earlier warning count: **106/106 tests**, TypeScript PASS, full SoulGolf package/tests lint **zero errors/warnings**, package and original-host iOS/Android exports PASS. New assembled synthetic test exercises navigation/selection, member-isolated bag read/write, explicit foreground permission, exclusive GPS lease, background release, account switch and logout cleanup together. Fixtures are not real account/device acceptance.

`SOULGOLF_MOUNT_MANIFEST_2026-11-13.json` lists every current package file/hash, known required host files, exact interfaces and required checkpoint artifacts. Session 1 must supply a complete transitive source/approved-media/native manifest; names of unavailable future route modules are intentionally unresolved, not invented. No dirty files were copied. Integration cannot be called fully mounted/physically tested before that handoff.

First iPhone Beta steps: (1) receive safe committed complete Session 1 checkpoint and Traditional Yoga/route/auth/location seam, (2) integrate one private synthetic-only Beta route in a reviewed isolated host candidate using committed owner order, (3) validate integrated host and all existing programs, (4) obtain signed Beta build/install authorization, (5) perform the six-step physical iPhone/Android plan above, recording actual outcomes. No real STRACKA/cache approval is needed for synthetic-only testing; real provider access remains prohibited. No push, merge, deploy, Metro restart, provider request or credits used.

## Reusable synthetic host harness and reproducible pins

Current tests: **110/110**; TypeScript and entire SoulGolf package/tests/support-harness lint pass with zero errors/warnings; original host and isolated package iOS/Android exports pass. `tests/support/soulgolfHostHarness.mjs` is a reusable synthetic host using published adapter modules. `soulgolfHostHarness.test.mjs` validates order/private route, account switching/return, Bag isolation, denied GPS permission, SoulWalk-owned lease, background and logout. `soulgolfPinnedManifest.test.mjs` validates committed file hashes and exact lockfile versions. No actual host auth/device result claimed.

See `SOULGOLF_CLEAN_CHECKPOINT_PROCEDURE_2026-11-13.md` for the exact receive/reproduce/import/wire/validate procedure. Latest Session 1 inventory commit `61c657d` still reports no accepted clean application checkpoint; approved source/media packaging and Traditional Yoga route remain its dependencies. The committed SoulGolf order-helper status supersedes its stale uncommitted note. Package stays unmounted.
