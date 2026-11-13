# Shared GPS and private route candidate

Continued from `d73ef4931f88ffeb2bde3fcf2e14a79c8f632771` on `codex/session3-soulgolf-clean-host-2026-11-13`, in the existing isolated unified-host worktree. No source audit repeated. This receipt supersedes the prior missing-shared-broker finding.

## Implemented GPS ownership

`locationOwnership.ts` provides a pure lease broker. Existing Guided, Freestyle and SoulSafe activity can coexist as before; Golf requires exclusive ownership and never pre-empts them. `ownedLocationCore.ts` holds leases across pending native watches, one-shot position reads, background start/stop queues and uncertain failures. An unconfirmed stop retains ownership. A queued start-stop-start retains its own reservation through every transition, closing the gap where Golf could otherwise acquire between operations. Releases are idempotent. No coordinates/member IDs are stored by the broker.

`ownedLocation.ts` binds the native facade and checks both persisted Expo task names plus read-only SoulSafe sharing status before Golf can prepare. Unknown task/storage/malformed sharing status fails closed. No session/token/coordinate is returned by that status check. No sharing record is cleared. Guided/Freestyle/SoulSafe call sites use the shared facade only for the native acquisition/stop/status operations; permissions, timers, Watch commands, activity/history storage and UI remain intact. Starting SoulSafe sharing reserves ownership until its existing cache write completes, preventing Golf from entering during that asynchronous setup. There is no forced walking/share shutdown on a Golf attempt.

Before a future explicit Golf GPS action, after verifying the current owner:

1. `await foregroundLocationOwnership.prepareGolf()`; if false, display an honest unavailable/in-use message and do not request a watcher.
2. Use `createCheckpointGolfLocationLease(foregroundLocationOwnership)` as the existing GPS adapter's acquire callback. If permissions or another activity change during the wait, acquire fails; do not bypass it or retry automatically.
3. Forward focus/AppState and member invalidation to the existing Golf GPS/navigation lifecycle so blur/background/logout stop the Golf watcher and release the lease. Do not transfer this Golf-only foreground lease into background tracking.

The wrapper owns actual Expo acquisition in this JS process; cold/restored background tasks are checked through native status before Golf. Synthetic tests do not prove physical native OS cleanup. Before device distribution, test real task restoration, permission timing, background interruptions and stop failures with existing accepted walking behaviors.

## Routing and identity

The current host's `App.tsx` has an established program-card `openProgram`, screen-state selection and Back callbacks. The smallest functional extension is one owner-gated program entry plus one Golf navigator render boundary. Auth needs no new client or member profile. `hostRoute.ts` prepares a route-neutral default-off request adapter: verify exact configured owner against the existing Supabase identity, reject stale open requests, return only from an actually opened Golf route on logout/account switch, and avoid redirecting unrelated active host screens. It accepts navigation callbacks, so it does not implement a second router.

No App.tsx route/card was wired in this change. The repository's Expo Router instruction versus existing screen-state architecture remains an integration choice before root binding; no router migration/dependency was introduced. At binding, preserve the current member revision/events and existing unsaved-walk behavior; do not use an auth-listener callback that redirects unrelated activities. Keep private Beta explicitly disabled until configured; no anonymous/public mounting. Programs remain prepared as Golf Beta first, Walk second, all remaining relative order unchanged.

## Traditional Yoga coordination and scope

Session 1 confirmed in direct coordination that no committed Traditional Yoga route was located. Its latest handoff is `f9d86b75874ea362c981fced304428e30ddfc35a`. Do not rebuild or copy dirty Yoga source. The exact Session 1 code fix `922fb3f9b5e613b5ac198c43c87b18b627199d1b` was reviewed and imported for **only** `programLineup.ts` and `chairYogaNavigation.test.mjs`: Chair Yoga stays under Yoga, never in the top-level Programs list.

Traditional Yoga's current explicit notice is technically independent of the Golf route. It can remain unchanged during a clearly scoped private owner-only synthetic Golf Beta; that does not establish Traditional Yoga availability or satisfy a public complete-program release. Keep the notice and do not relabel it as working content. Obtain the actual approved Yoga route from its owner before any release promising it. No exercise, video or Yoga navigation destination was substituted.

## Results and next step

343/343 automated tests pass, zero failures/skips; TypeScript and full-app lint pass with zero errors/warnings. Host iOS/Android exports pass after the native-call wrapper changes; final package-probe iOS/Android exports pass after the route helper change. Added tests cover pending operations, cold task observations, unknown native failures, sharing state, bypass prevention, owner routing and no unrelated-screen redirect. Auth/member storage tests remain green.

Shared GPS JS integration preparation is complete; the actual Golf root route remains unmounted. Next is reviewed binding of the prepared entry/navigator to the accepted host routing mechanism with owner-only/default-off policy, followed by integrated rendering/auth acceptance. Expo's 12 patch mismatches and physical walking/GPS/Watch regressions still gate native build/distribution. No upgrades, signed build, install, Metro, push, merge, deploy, provider request, paid download or cache activation occurred. Session 4 b48 component pin and all real STRACKA restrictions remain unchanged.
