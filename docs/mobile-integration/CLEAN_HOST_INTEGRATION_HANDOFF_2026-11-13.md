# Clean host + isolated SoulGolf preparation receipt

## Candidate

Path: `/Users/bob/Documents/Soulanova/Soulanova-SoulGolf-Unified-Host-2026-11-13`.
Branch: `codex/session3-soulgolf-clean-host-2026-11-13`.
Base: host handoff `156a0668ca47d0131b7504f8b60db1e443a93227`, app source `152d6e3eb53ef927ed7083cd0af8be3a1d1e6dd4`. Imported exact Session 3 package/test/docs blobs at `4a80098e3d573bec0cf21cda2169ecfd96c93160`, never dirty source. This candidate supersedes old “host checkpoint unavailable” statements; baseline is now available, mounting interfaces remain unresolved.

All 381 source-manifest hashes and all 16 required host paths verified before adding files. `npm ci --offline --no-audit --no-fund` reproduced 748 dependencies in this new worktree. Existing package/lock, App/navigation, Supabase, media, native/Watch and walking code unchanged. No local environment, key, token or identity copied. Earlier Session 3 isolated branch remains unchanged.

## Prepared adapters, not mounted

`createCheckpointGolfAuth` reuses the existing Supabase client getUser/onAuthStateChange. A compile-time test accepts the actual host client type. Same-member refresh stays valid; account switch/logout invalidates; cleanup unsubscribes once. No async verification occurs inside the Supabase event callback, and no token is read. Runtime tests use synthetic client events, not real member sessions.

`createCheckpointGolfLocationLease` requires a host atomic `acquireGolfForeground` ownership implementation and foreground-state predicate. Denial/background fails closed; release idempotent. It is an adapter contract, not a functioning shared broker. The candidate intentionally does not change SoulWalk/FreeWalk/SoulSafe or start any watcher. Before mounting, the broker must cover guided foreground subscription, GUIDED_GPS_TASK, Freestyle GPS_TASK and SoulSafe sharing/one-shot activity, plus outstanding async starts, cleanup and account changes. A Golf-only lock cannot establish exclusivity with existing walking tasks and is not accepted as a substitute.

Program order is prepared/committed but host UI is unchanged: SoulGolf Beta first, SoulWalk second, others retain exact existing relative order; Chair Yoga remains under Yoga. Do not claim SoulGolf is visible or installed.

## Exact unresolved routes

Host App.tsx exposes `programs`, `openProgram(title)`, `screen/setScreen` and Back callbacks. YogaProgramSelectionScreen's Traditional Yoga callback still calls Alert with a handoff notice. Required Traditional Yoga module/commit is absent; obtain its approved route from that owner or an explicit owner scope decision retaining its unavailable state. Do not fabricate a class or substitute Chair Yoga.

Existing routing is local screen-state, not Expo Router. AGENTS requires Router for navigation, but migrating the entire host is outside this bounded task. No second router or new host route is introduced; the accepted extension mechanism must be resolved before mounting. Supabase client API compatibility is established, but actual host member-revision callbacks still need wiring only after route/GPS gates pass.

## Version/provenance review

Source remains pinned to Session 4 b48d73e. The actual commit and all 32 upstream blobs were checked in `/Users/bob/Documents/Soulanova/SoulGolf-Build1/integration/course-explorer`. SOURCE_PROVENANCE_RECEIPT records commit-object SHA-1, tree and manifest SHA-256, availability and portability limit. The host repository need not pretend b48 is its own ancestor. Off-machine reproduction needs an approved source archive/reference; current imported byte hashes and the separate source repository are available locally.

Reviewed Session 4 `18eba166` versus b48: one guard rejects nonfinite current time in fixIssue. Not imported; no silent pin/hash change. Review/test that safety patch as a deliberate source update before real GPS. Later standalone OSM changes do not authorize copying unrelated screens or data.

An online read-only Expo compatibility check confirms 12 patch mismatches: Expo58.0.21→~58.0.25 and asset/audio/dev-client/font/linear-gradient/location/notifications/sensors/status-bar/task-manager/video patches (exact versions in JSON). Offline check's “up to date” result is explicitly unreliable and is not approval. No automatic upgrades or package/lock modifications. Native build remains HOLD pending a reviewed compatible patch set and native configuration/regression checks. JS exports are not native compatibility proof.

## Verified results

328/328 tests passed, zero failed/skipped. TypeScript and **full-app** lint passed, zero errors/warnings. Host iOS/Android and all-export SoulGolf scratch-probe iOS/Android exports passed. Tests preserve 276 host cases plus Golf contracts/adapters. Synthetic harness does not prove real auth, RLS, device permissions or GPS accuracy. No actual host route mounted.

## Next actions

1. Provide approved Traditional Yoga route/commit or explicit scope decision, and resolve accepted routing extension.
2. Provide/review shared GPS ownership protocol across existing Guided/Freestyle/SoulSafe lifecycle, then bind the tested Golf-side lease. Preserve all Watch/background behavior.
3. Reconcile member event/revision hookup and private Beta allowlist; then mount only in this isolated candidate using existing card styles and approved order. Re-run full tests/lint/type/exports and host navigation/member isolation acceptance.
4. Review Expo patch set before any authorized native build. Obtain separate signed Beta build/install approval and perform physical iPhone/Android plan. Real STRACKA access/caching/downloads remain disabled; synthetic testing needs no credits.

No push, merge, deploy, Metro start/restart, native build/install, STRACKA request, credit spend, other-session file edits or Production changes.
