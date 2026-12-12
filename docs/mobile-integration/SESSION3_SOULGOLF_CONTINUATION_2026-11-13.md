# Session 3 SoulGolf continuation — independent kit ready, host integration blocked

Continues local commit `5ca5c825e62b2cb095f85cc1fde072993e0f032c` on `codex/session3-soulgolf-mobile-beta-2026-11-13`. Owner's previously truncated requirements are now complete; that blocker is resolved. **No host route/card was wired and no merge was performed.** This report supersedes the initial 60/61 test status without discarding the original observation.

## Superseding Session 4 cache directive

Owner-requested coordination relays Ryan’s clarification: no STRACKA data may be cached on servers/platform; only end-user devices may cache data called through the app. This supersedes the historical ten-minute server-cache allowance below. Session 4 is disabling legacy Mac/server course persistence while retaining backend-only credentials and an immutable credit ledger. Real device cache remains disabled until its duration/scope are approved; 30 days is not approved. Session 3 made no provider call or activation.

`maxUIResultAgeMs` is only an in-memory view freshness ceiling; it is not a server-cache policy, device retention approval or permission to retain licensed data. The integration policy explicitly sets serverCourseCache/deviceRetentionApproved/licensedDeviceCache false. Do not mount the older cached bridge or enable provider-derived persistent catalog/profile data until the new committed handoff is reviewed.

Requested handoff: `docs/course-explorer/SESSION3-CACHE-HANDOFF.md` in Session 4’s repo. At coordination check, committed HEAD was `c2a6be9bc10bfab5aa227e61830e4ee0a2d890e2` and the handoff was not yet committed. Session 3 acknowledged the requirements directly to Session 4 and requested the final source SHA. No active files were read as a replacement for the audited pin or modified.

## Independent implementation

Public host-kit entry is `mobile-app/soulgolf/index.ts`:

- `SoulGolfBetaEntry`: unmounted mobile panel with Beta label, Course Explorer/My Golf Bag/GPS choices, signed-out/private-Beta-disabled states, accessible labels and >=44-point touch targets. No location, storage or network work happens on render.
- `SoulGolfCanonicalPanel`: controlled composition slot for the existing canonical content plus Back callback. It does not duplicate a course catalog/search renderer or add a host navigation system.
- `createGolfAuthBoundary`: reuses host `auth.getUser()` verification; rejects absent/anonymous/switched members, bounds verification to 12 seconds and invalidates dependants on failure or timeout. The host forwards existing auth-change events; same-member refresh preserves the session.
- `createSoulGolfMemberStorage`: prior tested member namespace/readback seam; no migration or reads of standalone legacy keys. It is phone-local storage separation, not encryption, backend authorization or cloud sync.
- `createGolfDiscoveryAdapter`: injected existing client, authenticated/private-Beta-only calls, allowlisted course filters, no implicit member/GPS/diary transfer, no retry or persistent cache. Stale results are rejected after logout/newer requests. Response expiry is shortened to the earlier upstream deadline or ten minutes from request start; it is never extended. Detail/maps return unavailable without invoking a client detail endpoint.
- `createGolfGPSAdapter`: wraps an injected canonical GPS controller, requires explicit enable, route focus, foreground and verified membership; acquires a host-provided exclusive location lease. It stops/releases on blur, background, logout, auth failure or disposal and handles late starts. No native permission or application configuration changed.
- `bindGolfSessionLifecycle`: coordinates invalidation of storage/discovery/GPS and clears transient course/connection state on account change; no second member profile or auth client.
- `bindCanonicalSoulGolf`: checks export interface version and exact source pin. This is compatibility metadata, not proof of licensing or server authorization.

These seams use synthetic fixtures only and remain unmounted. No claim is made that the actual existing Course Explorer has already accepted the injected client or that a real device has executed the GPS adapter.

## Canonical Session 4 export contract

Audited latest committed source remains `integration/stracka-course-explorer` at `bcb9af4f84120fac373d22f87cf17fcbd0660ee6`. It is read only; no live file imports/symlinks, edits or unfinished cherry-picks from that worktree.

The canonical package implementation must remain single-source. The host-kit expects:

| Contract export | Reuse actual existing source | Required adaptation before binding |
|---|---|---|
| `CourseExplorer` | `StrackaCourses` + `initialStrackaSession` | Allow client/session injection. Current component constructs `StrackaClient` internally, so it cannot yet enforce the host discovery-only adapter merely by importing it. Clear rows, owner bridge code, detail and selected-course state on member invalidation; enforce expiry while displayed. |
| `MyGolfBag` | `Bag` and existing bag domain logic | Existing `onSave` must use scoped storage and current-member/readback verification. Preserve original standalone data; no silent import. |
| `createGuardedGPS` | Existing `createAutomaticGPS`/refresh-watch/GPS domain logic | Expose start/stop/dispose with dependency injection. Native bindings stay canonical; host controls focus/AppState and shared location lease. Do not mount the standalone root or its automatic watcher globally. |
| `apiVersion: 1`, `sourceCommit` | Exact reviewed commit | Provide an immutable completed package/export pin. Reject unknown version/pin; a newer commit requires review rather than automatic trust. |

The interface is established in Session 3; the actual distributable canonical package/export is still a handoff dependency. No package or remote URL has been fabricated. Do not copy the standalone App, its Watch mock, identity, private settings or app.json. Do not replace SoulWalk's native/background location configuration with SoulGolf's standalone settings. There is no installed duplicate provider SDK or rewritten geometry algorithm.

Historical, now superseded: the captured `THIRTY-DAY-CACHE.md` describes the prior private policy as ten minutes and agent provider calls disabled, with proposed 30-day encrypted caching restricted to a Node-only synthetic harness. **Real licensed device cache stays disabled, paid downloads stay disabled, maps stay disabled, and no public access is enabled.** No live private policy, provider credentials, licensed responses or paid ledger were opened. The adapter's ten-minute ceiling cannot authorize retention, data import or device storage. Provider-approved details/targets must remain unavailable until Session 4's separate evidence gates are satisfied.

## Committed host checkpoint review and precise Session 1 dependency

Reviewed committed roots `5370208`, historical remediation `665fe14`, and documentation successor `d307b9b`. None contains the newer Dashboard/SoulStretch/Meditation/Tai Chi/Chair Yoga/Yoga screen set visible in active mobile working state, and the committed App routes do not represent the current completed feature host. The JSON checkpoint review records presence/absence; filenames alone are not the approval criterion. No suitable current committed integrated host was established.

**Required at Session 1's next natural handoff, without interrupting current work:**

1. A clean, committed, owner-accepted host checkpoint/branch + exact SHA containing all completed programs, current Dashboard/program registry, authentication/lifecycle and existing Watch/SoulWalk functionality. It may be a valid pre-Yoga checkpoint if unfinished Yoga remains separate; do not prematurely commit or copy unfinished work just for SoulGolf.
2. Identify the intended Beta-card/route extension point and Back behavior. Existing instructions specify Expo Router while the old committed App uses local screen state; the handoff must identify the actual current routing contract. No navigator migration is introduced by this task.
3. Provide the existing verified-member/auth-event interface and the location ownership/lifecycle interface used by SoulWalk, plus instructions for account switching and active-workout navigation. The Golf adapter needs an exclusive lease or equivalent host guarantee, not simultaneous independent watchers.
4. Include matching package/lock/config/native/plugin metadata and the current regression/typecheck/lint results. No .env, signing material, Pods, build products or credentials are requested.

Session 3 will compare/rebase or merge only after that checkpoint is agreed and reviewed in its own checkout. No merge is authorized by this audit. Session 1 need not add Golf code or surrender its active tree. Existing active-tree edits were not copied. Session 4 coordination here is a pinned-source review and this explicit contract handoff, not edits or API operations in its active environment.

## Existing 60/61 failure diagnosed and corrected

The failing integrity test used `StrengthLibraryCatalog.sourceFile`, a historical provenance filename (12 do not exist under those historical names). `strengthLibrary.ts` already maps all 17 entries to bundled Metro aliases; all 17 alias bytes match the manifest hashes. No video is actually missing from that mapped set.

Only the test's path lookup now uses the existing static Metro mapping, preserving every original SHA-256/approval/duration/dimension check. This mirrors the relevant already-committed historical remediation but imports no other changes from that commit. **No workout, approval status, video, asset alias or runtime mapping changed.** See `BASELINE_MEDIA_TEST_DIAGNOSIS_2026-11-13.json`.

## Validation and device acceptance preparation

- Full isolated mobile suite, run from its expected `mobile-app/` working directory: **82/82 PASS, zero failures/skips**. Includes original 61 tests, prior five member-storage tests, thirteen integration tests and three synthetic entry/slot tests.
- TypeScript `--noEmit`: **PASS**.
- ESLint for all new SoulGolf TS/TSX files with the existing Expo preset: **PASS**. The old committed host still lacks an ESLint flat configuration; no unrelated lint/source migration was introduced.
- UI checks traverse synthetic React elements and execute handlers using inert native primitives. They are not native rendering, screenshots or physical layout/VoiceOver/TalkBack proof.
- Prior 19 pinned SoulGolf domain tests remain recorded; they were not re-run to inflate counts.

After host/package handoff, execute on iPhone and Android development builds: Beta card and Back; logged-out disabled tools; A/B bag isolation; silent/failed storage; verified course selection and expiry; denied/revoked permissions; focus/background/foreground/dispose; competing SoulWalk location lease; no background Golf watcher; large text, keyboard, screen reader and 320/390-point widths; maps/detail/paid actions unavailable; provider secrets absent from bundle; existing Watch and all programs unchanged. Use synthetic/mock course fixtures first. Real source/device accuracy and provider tests require Session 4's separate approvals. No server or paid endpoint is needed for the prepared tests.

**No push, deployment, Metro operation, native build/reinstall, provider request, credit spend, global setting change or other-session modification occurred.**

Cache-directive validation: 83/83 isolated tests PASS, zero failures/skips; TypeScript and new-kit lint PASS. No provider calls, live licensed cache, host navigation or native/source-session changes.

## Final package-preparation milestone

Supersedes earlier missing-cache-handoff status: Session 4 committed cache handoff `4c7f6ead5f232f240d7bae4777ca3dd8ad78a85c` has been reviewed. Native injectable canonical exports remain pending. Completed unmounted navigator, synthetic course selection, permission and GPS lifecycle adapters. All 95 tests pass; TypeScript and SoulGolf package/test lint pass. Full-host lint using the existing Expo preset reports 31 errors / 12 warnings outside this package; no unrelated host fixes were made. Physical device behavior remains untested. See FINAL_SOULGOLF_HOST_INTEGRATION_2026-11-13.md for exact host assembly and installation gates.
