# Unified mobile reconciliation — 2026-11-14

Branch: `codex/session3-soulgolf-clean-host-2026-11-13`.
Worktree: `/Users/bob/Documents/Soulanova/Soulanova-SoulGolf-Unified-Host-2026-11-13`.
Starting HEAD: `752a5486681a85d3c335adc17cb4a2ce56e62a9c`.

## Source reconciliation

- SoulGolf restoration `44ce56f`, home tagline `020d404` and one-tap/photo header `fc69d9b` are ancestors of the unified host. Golf, HomeHero, Watch and native iOS files are byte-unchanged by this integration.
- Yoga discovery `cfdafd477dee279a5445b4a0a21ed1882f4b7d1a` was absent. Read committed blobs from the separate SoulGolf-Mobile-Integration repository; ported its screen, catalog adapter and JSON verbatim. Adapted only host routing and source-specific route tests. No merge/cherry-pick, old App replacement, or unrelated `b84312c` import.
- Reused existing `assets/programs/yoga.jpg`, byte-identical to source Yoga artwork; no duplicate media.
- Yoga opens authenticated read-only discovery (12 Beginner, 12 Intermediate, 12 Advanced; original ordered 12-movement sequences, catalog loop metadata 2/3/4). Traditional Yoga remains deferred. Discovery contains no player, media resolver invocation, storage or network operations. Catalog metadata explicitly keeps playback unavailable and movement media pending. Existing private owner-gated player code is preserved but not reachable from this discovery screen; no private-media bypass is introduced.
- SoulGolf remains first, SoulWalk second; all other programs retain relative order. One-tap Course Explorer, photographic header and approved tagline are retained. Real STRACKA/Golf GPS gates unchanged; OSM and synthetic labels retained.

## Lint provenance

Current unified baseline and final lint: **0 errors / 0 warnings**. Reproduced the older source commit under the same current ESLint configuration using in-memory committed blobs only (no edits in source worktree):

| Older-source file | Errors | Warnings |
|---|---:|---:|
| FreeWalkScreen.tsx | 15 | 4 |
| SoulWalkScreen.tsx | 13 | 6 |
| SoulFuelScreen.tsx | 2 | 1 |
| SoulSafe.tsx | 1 | 1 |
| Total | 31 | 12 |

Findings concern hook state/effects, refs/purity/immutability, dependency arrays, unused variables, array-type style, duplicate imports and unescaped JSX entities. None belongs to newly imported Yoga files; none was transplanted. No unrelated functionality was changed to remediate another worktree's baseline debt.

## Validation

- Full mobile suite: **381 passed, 0 failed, 0 skipped** (includes existing Golf one-tap/photo header, tagline, GPS lease/member lifecycle checks and five added Yoga checks).
- TypeScript noEmit and full-app ESLint: PASS, **0 errors / 0 warnings**.
- iOS and Android offline JavaScript exports: PASS. These are not native archives/builds.
- Swift parse: Watch view/connectivity/timeline and iPhone Watch bridge PASS.
- Compiled host Swift checks: 13 Watch landing-priority + 13 payload validation assertions PASS; 8 Watch lifecycle scenarios PASS. Not physical-device tests.
- React review: unconditional hooks, member-keyed discovery remount, read-only data, accessible level tabs/expanded states/Back control, no media/network side effects.
- Initial full-suite invocation from repository root encountered cwd-dependent fixture paths; rerun from required `mobile-app` directory passed in full. No application defect was inferred from the wrong-directory invocation.

## Physical-device gate

Source reconciliation does not prove installed binary/bundle identity. Previous installed-native receipt references `13af9cb`; no native installation was performed here. Separate owner authorization is required for one combined Development iPhone/Watch build/install. Keep ignored owner configuration private; verify Development identity/signing/pairing and listener ownership before authorized installation. Preserve Metro 8081/8082/8083 and media service 8093.

After an authorized combined installation: verify tagline and real wellness dashboard unchanged; Home → Golf opens Explorer in one tap with photographic header, 18 holes, Bag/status/back; Yoga opens all three discovery levels and ordered lists with no playback; verify logout/account-switch reset, SoulWalk GPS priority, Watch connection/stale/clear behavior. No provider requests, credits, native build/install, Metro restart, public deployment, push or merge were performed by this task.

## Exact imported source hashes

| File | SHA-256 |
|---|---|
| `mobile-app/YogaDiscoveryScreen.tsx` | `439f383d687469c76e3f9601479529cdb878246fb0cbb8a1994d1e532dee044b` |
| `mobile-app/yogaMobileCatalog.ts` | `3aa71ed98ac91c34b73c7300875fe1573f5fa8b0f94b32eea5d6adc63de4720c` |
| `mobile-app/assets/yoga/yoga-mobile-catalog-contract-v1.json` | `c85922b90d6d92d6eaba086bfa5218fb0f34dea22fba2386159031c6137c6bf5` |
