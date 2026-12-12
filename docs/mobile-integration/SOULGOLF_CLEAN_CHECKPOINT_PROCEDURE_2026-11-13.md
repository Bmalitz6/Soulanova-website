# SoulGolf integration procedure for the next accepted host checkpoint

## Current status

Session 3 package is prepared, versioned and UNMOUNTED. Source components remain pinned to Session 4 `b48d73e60bfb1ab35c02952176c64de209ca59a7`; no later runtime changes silently imported. Owner program order is committed in `d14f07d99005a02ac32ae7c2ef30c61e8e507e70`: SoulGolf with visible Beta badge first, SoulWalk second, others unchanged. Source hashes, two presentation adaptations and one behavior-neutral type-style adaptation remain recorded.

`SOULGOLF_MOUNT_MANIFEST_2026-11-13.json` pins all package/test files, exact peer/tool versions, package/lockfile SHA-256 and required host interfaces. Its tests verify the hashes and dependency versions. Package JSON ranges are not themselves exact pins; the committed package-lock and recorded versions provide reproducibility. Future host versions/interface implementations are unresolved requirements, not falsely described as pinned.

## Receive and validate Session 1 checkpoint

1. Receive full immutable SHA, repository/branch, accepted source manifest, approved asset retrieval/hash manifest, matching package/lock/native configuration, exact Traditional Yoga route export, and route/member-auth/foreground-location integration points. Do not substitute a documentation-only commit or dirty checkout. Latest inspected `61c657d` remains documentation/inventory only and explicitly NO-GO; application-source base is still `5370208`.
2. Reproduce that commit in a new authorized isolated host checkout. Exclude ignored `.env*`, secrets, generated build output and unapproved/review/rollback media. Retrieve only approved required media by the supplied reproducible procedure. Do not copy from active Session 1 files or symlink its source. Session 1's currently reported dirty-tree passes are not clean-checkout evidence.
3. Run the checkpoint's full tests, typecheck, lint and both platform exports before integration. Confirm all existing programs and Watch/native config are intact. Validate required interfaces from the mount manifest; if any interface/module/asset is missing, stop mounting and report the exact gap rather than inventing a replacement. Do not alter native SDK/dependencies merely to satisfy the Golf import.

## Selective import and private route

4. Record the immutable Session 3 handoff SHA from the master entry accompanying this procedure. Review every packageFiles/testArtifacts path against the host checkout. Import only those exact committed blobs plus the manifest/procedure docs after inspecting overlaps; do not cherry-pick the whole Session 3 branch or replace App.tsx, package/lock, native projects or master handoff. Preserve the host master content and append integration evidence. If the host's accepted dependency lock differs, compare exact peers and run compatibility checks; do not overwrite it to make a hash test pass. The manifest test references the Session 3 baseline lock; preserve its evidence and document an explicitly reviewed new host dependency receipt/test when needed.
5. Use existing card type/component and existing authorized host route extension. Apply `prepareSoulGolfProgramOrder(existingPrograms, soulGolfCard, titleAccessor)` and show `SOULGOLF_PROGRAM_ENTRY` title/Beta/golf-outline metadata in the host card. Keep every other card object, artwork, handler and relative order. Yoga/Chair Yoga nesting is unchanged. No second app registration or router.
6. Bind one private synthetic-only Beta route. Construct a fresh verified-member auth boundary, member storage, permission/GPS adapters and navigation controller per member-session revision. Call verify before enabling choices. Connect existing auth change/sign-out events, focus/AppState and Back/onExit. On logout/account change invalidate storage, dispose controllers/timers/subscriptions and clear/remount canonical transient UI before the next member is displayed. Do not fabricate IDs or enable anonymous access.
7. Inject the synthetic Explorer and canonical Bag/map through existing render interfaces. The demo's eighteen holes and simulated fixes are fiction, never real member course data. Its bag is memory-only. A genuine Bag receives explicit member-scoped storage onSave with readback confirmation. The map owns neither permissions nor GPS; host supplies reviewed geometry, original source/expiry and caller-owned Fix/null. Connect explicit location action and shared SoulWalk/Golf exclusive lease; stop/release on blur, background and logout. Do not wire provider clients, caches or downloads.

## Validation and iPhone Beta authorization

8. First run the committed reusable synthetic harness:

```sh
cd mobile-app
node --test tests/soulgolfHostHarness.test.mjs tests/soulgolfPinnedManifest.test.mjs
node --test --test-concurrency=1 tests/*.test.mjs
```

Then run the host's TypeScript/lint/export commands. The support harness imports published adapter modules and exercises auth events, member switching/return, Bag namespace isolation, program order/Back, denied permission, occupied SoulWalk lease, background and logout. It has no real auth, storage, OS location or provider access. Do not cite synthetic passes as real member/device acceptance.
9. Perform integrated route/rendering tests using the accepted host test infrastructure. Check existing program destinations, approved art, main Programs order, Beta/private gate, large text/accessibility, permission races, account switching and no stale data. Do not start/restart active Metro or perform signed builds without the next authorization. Prior full-host lint debt must be addressed/reviewed in the accepted host, not waived by package lint.
10. After integrated gates pass, request owner authorization for a signed private development/Beta build/install. On iPhone/Android use the physical plan in SOULGOLF_FINAL_MOBILE_HANDOFF_2026-11-13.md: Programs order/Back, 18 fictional holes/tees/map controls/GPS failure states, bag validation, existing approved test-member isolation/logout, real OS permission/focus/background behavior and exclusive location ownership. Record actual PASS/FAIL/NOT TESTED. No real STRACKA request is required or authorized for the synthetic Beta.

## Independently verified Session 3 results

110/110 automated tests passed; TypeScript passed; full SoulGolf package/test/support-harness lint zero errors/warnings. Both package scratch-harness and original committed-host iOS/Android exports passed offline. No dev Metro server, native build/install, physical acceptance, provider request, paid credit, cache activation, push, merge, deploy or other-worktree changes. Future actual-host readiness is conditional on steps 1–9; current component readiness does not establish it.
