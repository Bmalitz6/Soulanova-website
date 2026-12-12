# Session 3 — Development Build 19 archive and device installation

- Recorded: 2026-11-22 UTC
- Worktree: `/Users/bob/Documents/Soulanova/Soulanova-Session3-Outline-Interruption-Review-2026-11-18`
- Branch: `codex/session3-outline-interruption-review-2026-11-18`
- Approved app-source commit: `270850602dab369ab8f1a7ee432a86fb73a058fe`
- Source tree: `49559bc981d15c9b0380ff759b4f7ee2961b30a9`
- Cache-preview implementation commit: `270850602dab369ab8f1a7ee432a86fb73a058fe`
- Build: iOS/WatchOS Build 19, Development owner-field configuration.

## Build provenance and validation

Created a clean `git archive` source snapshot from the approved commit at `/private/tmp/Soulanova-Build19-source-2708506`. Uncommitted Daily Inspiration files were excluded. Xcode used the snapshot's `index.ts` for the Release bundle. The existing Xcode env files were copied only into this temporary snapshot after the first archive attempt failed because `NODE_BINARY` was absent; that failed attempt produced no archive. The retry completed successfully. Existing `node_modules` and CocoaPods dependencies were reused through links; no source files in those other worktrees were changed.

Archive: `/private/tmp/Soulanova-OwnerField-StonyFord-Build19-2026-11-22.xcarchive`.

- Xcode archive: **PASS**.
- App `com.soulanova.wellness`, version `1.0.0`, build `19`; Watch `com.soulanova.wellness.watchkitapp`, version `1.0.0`, build `19`.
- App and embedded Watch signatures: **PASS**. Both use the Build 18 Development team and Apple Development signing identity.
- App and Watch entitlements match Build 18. Development project, owner binding, signer pin set, cache-enabled setting, derived-Watch setting, and native integration baseline remain unchanged. Native integration baseline remains `57a1914b7880bc3242570d4709ff6b35ad709443`.
- The generated Release JS bundle contains the `customerReceive: true` property. Its source path in the Xcode bundle phase is the clean snapshot. The archived `main.jsbundle` is Hermes bytecode, and its SHA-256 is `661e8bfd0897e15064a39b107aa47cc2f53d874300f0e23b1b168786aeff2ebc`.
- Related cache/course-flow/owner-field tests: **79/79 passed**; Watch owner-field navigation/build-environment/V2 diagnostic tests: **11/11 passed**; TypeScript, Expo lint, Development owner-field config validation, and archive signature checks: **passed**.

No backend deployment, provider request, STRACKA charge, Production operation, or cache/key/app-data clearing occurred.

## Device installation and acceptance

Before installation, CoreDevice reported iPhone 18 Pro Max Build 18 and paired Apple Watch Ultra 3 Build 18. The signed iPhone app and embedded signed Watch app were installed in place using their existing bundle IDs:

- iPhone: install **PASS**; post-install inventory reports `com.soulanova.wellness` Build 19.
- Apple Watch Ultra 3: install **PASS**; post-install inventory reports `com.soulanova.wellness.watchkitapp` Build 19.
- No uninstall or app-data clear was issued. Existing app identity/team/entitlements were retained. Secure Enclave/cache contents were not read or exported.
- Launch: **BLOCKED**. CoreDevice refused both launch requests because the iPhone and Watch were locked. No unlock/passcode bypass was attempted.
- Physical Stony Ford cache-to-preview display: **NOT VERIFIED**. App launch and the required on-device course selection remain pending unlock. No claim is made that Build 19 displayed the cached holes.
- Real STRACKA V2 course transfer to Watch: **NOT VERIFIED**; no course transfer was performed, and the Development derived-Watch setting remains as in Build 18.

Exact owner action to continue: unlock the iPhone and paired Watch, then leave them available. Session 3 can retry the authorized launch and verify Build 19. The owner must then select the existing Stony Ford course in the authenticated app for physical cache-display acceptance. Do not fetch provider data or spend credits.

## Canonical handoff reconciliation

Canonical path: `/Users/bob/Documents/Soulanova/Soulanova-website/docs/SOULANOVA_MASTER_HANDOFF.md`. The shared lock was acquired for read-only reconciliation. Current canonical SHA-256 is `c4eb2bbf7d12a08f61f8f6f59bf22256bb361ddde89c1f0ba3d03a77b655ff2f`; latest Session 3 receipt SHA-256 is `671c6bfc216799a90ea12f273a04e8f2da0c0069420a6caaa13ae77e28e77b75`. Because the states differ, this update remains append-only pending and no canonical bytes were overwritten.
