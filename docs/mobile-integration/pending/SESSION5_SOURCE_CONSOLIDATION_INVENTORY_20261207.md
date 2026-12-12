# Session 5 source-consolidation inventory contribution

**Captured:** 2026-12-07 02:08 UTC. **Scope:** Session 5 provider/acquisition/backend, plus shared Git/host visibility available to this worktree. This is an evidence-backed contribution for Session 3’s consolidated owner-approval inventory, not yet the all-session inventory. Session 1, 2, 3, and 4 findings are pending. No source, branch, worktree, cloud resource, customer data, or asset was deleted, moved, or archived.

## Authorities observed

| Surface | Observed authority | Current evidence / limitation |
|---|---|---|
| Mac Git repo | GitHub `Bmalitz6/Soulanova-website`; local source repo `/Users/bob/Documents/Soulanova/SoulGolf-Session5-STRACKA-GPS` is a linked checkout of this repository | Remote `origin` is `https://github.com/Bmalitz6/Soulanova-website.git`; GitHub default branch is `main`. |
| Development source branch | `codex/build96-consolidated-2026-12-03`, currently `b0a98d2b6ccb4fbe86d1b6d81888d4b78199ca18` on local shared ref and `origin` | Confirmed in latest Vercel preview metadata. Build 113 candidate is from this source. This is the agreed Development branch; Session 3 owns integration. |
| Production source | GitHub `main` is the default branch; local `main` is `09529d42f472827dd44f4c6f8756f9416cfe1193`, `origin/main` is `1b09f3e897948b16a8a7c4aa4930f9fe8fb8b7ef` | Local and origin refs diverge. Vercel’s latest `soulanova-website` deployment is `READY` but `target:null` and project reports `live:false`; Vercel Production branch binding was not exposed by this read. Do not call `main` a verified Production release branch until Session 3 checks branch protection and Vercel production binding. |
| Session 5 backend source | `/Users/bob/Documents/Soulanova/SoulGolf-Session5-STRACKA-GPS`, branch `codex/session5-stracka-gps-retest-2026-11-16` | New commit `757298272e7f07a98193fae0ab648856c4b0f18d` mounts generic signed V2 discovery/acquisition composition. It is **not yet on the Development branch**. Worktree still contains 55 pre-existing unrelated modified/untracked entries; preserve them. |
| Vercel | Team project `soulanova-website` (`prj_dMMzPIdHf9o5dXuGu8qL3db0fu2I`) and separate `soulanova-sms-compliance` | No separate SoulGolf project appeared in the connected account. Latest website preview deployment is commit `b0a98d2b6ccb4fbe86d1b6d81888d4b78199ca18`, branch `codex/build96-consolidated-2026-12-03`; no Vercel deployment was changed. |
| DigitalOcean Development | Droplet 619343811, `golf-dev.soulanova.com`; service `soulgolf-synthetic.service` | Active, Node v24.22.3; HTTPS health 200. `/opt/soulgolf-dev` is a hash-installed file tree, not a Git checkout and does not identify a source commit. Current route list lacks `POST /v2/course-discovery`; `POST /v2/course-once` reports ready. No provider request occurred. Current gateway SHA-256 `869777140a0826ae14378d3722fa51eda43b3ae1005688ee35ceb69a02102590`; route module `5d2dd6c105c470f93ef524688f4e324b9ef025e9fbb7e8c090e3e2a12b184970`; geometry module `0a13e995b9db89292eb814d7b1557a86d2e52706f93efcbb7c166290f7170800`; deployed legacy acquisition module `52e61614c491053218d1cbe390348ca045816102245dad42da5ea8fe53d66927`; service unit `318f13d45bc18ba66024fbba37af33e836b84c11cb36d17750e7fdd9a3af787e`. The new candidate was hash-staged and syntax/import checked, then restored before service restart pending authoritative-branch reconciliation. Protected rollback snapshot: `/var/lib/soulgolf-dev/rollback/dynamic-course-v1-75729827/source-snapshot.tar`, SHA-256 `456665e6983b2bf44ead8d3fed5373cb6277c44b3c5d80ad187657f6fa8ab4bf`. The service remained active and health returned 200 after restore. |
| Supabase | Projects `Soulanove Development` (`rhkaerduobytsmezllpe`, ACTIVE_HEALTHY) and `SoulaNova Project` (`dscbavbnlubfmfhudqwy`, ACTIVE_HEALTHY) | CLI reports neither local project link is configured. Development has active SoulGolf Edge Functions: `soulgolf-course-cache-access` v20, `soulgolf-round-sync` v18, `soulgolf-watch-authority` v3, `soulgolf-watch-pairing` v18. Deployed source entrypoint paths are ephemeral `/tmp/user_fn_...`; CLI inventory does not establish a canonical source commit. Session 4 owns database/function source reconciliation. No Supabase changes were made. |
| Google Drive | ChatGPT Drive-backed Space listing returned no accessible Spaces | This only establishes that no Space was visible through this connector; it does not inventory the owner’s entire Google Drive. Session 3/owner must supply the authoritative Drive roots or enable the appropriate access before Drive source can be reconciled. |

## SoulGolf source/worktree inventory on this Mac

The shared Git repository currently has 21 registered worktrees. Dirty counts are captured without reading or changing their worktree contents; **every dirty worktree is a preserve/no-remove item**. Paths with zero dirty entries still require ancestry/content reconciliation before removal.

| Branch | HEAD | Dirty entries | Worktree |
|---|---|---:|---|
| `release/soulstrength-production-prep` | `97558ce927a9` | 3061 | `/Users/bob/Documents/Soulanova/Soulanova-website` |
| `codex/build96-consolidated-2026-12-03` | `b0a98d2b6ccb` | 26 | `/private/tmp/soulanova-build90-enrollment-reset` |
| `release/pilates-production-cleanup-2026-11-08` | `9612d41c41c5` | 1 | `/Users/bob/Desktop/Soulanova/07 Documentation/Production_Inventory/Pilates_Cleanup_Review` |
| `codex/soulstretch-progression-2026-11-09` | `126ace55dad4` | 32 | `/Users/bob/Desktop/Soulanova/07 Documentation/Production_Inventory/Release_2_Website_Review` |
| `codex/chair-yoga-mobile-2026-11-13` | `b84312c7e7fb` | 139 | `/Users/bob/Documents/Soulanova/Soulanova-ChairYoga-Mobile-Integration-2026-11-13` |
| `codex/mobile-phase1-2026-11-10` | `5370208f6b42` | 119 | `/Users/bob/Documents/Soulanova/Soulanova-mobile-phase1-2026-11-10` |
| `codex/mobile-phase1-build7-integration-2026-11-10` | `5370208f6b42` | 126 | `/Users/bob/Documents/Soulanova/Soulanova-Mobile-Phase1-Build7-Integration-2026-11-10` |
| `codex/mobile-premium-redesign-2026-11-15` | `df28c463e969` | 203 | `/Users/bob/Documents/Soulanova/Soulanova-Mobile-Premium-Redesign-2026-11-15` |
| `codex/mobile-clean-checkpoint-2026-11-13` | `ae3bfcbb77fb` | 6 | `/Users/bob/Documents/Soulanova/Soulanova-Mobile-Release2-Checkpoint-2026-11-13` |
| `detached` | `5370208f6b42` | 115 | `/Users/bob/Documents/Soulanova/Soulanova-release2-mobile-remediation-2026-11-08/integration-worktree` |
| `codex/session3-course-ram-review-2026-11-18` | `0d935f65f793` | 1 | `/Users/bob/Documents/Soulanova/Soulanova-Session3-Course-RAM-Review-2026-11-18` |
| `codex/session3-outline-interruption-review-2026-11-18` | `1bc25266139d` | 19 | `/Users/bob/Documents/Soulanova/Soulanova-Session3-Outline-Interruption-Review-2026-11-18` |
| `codex/session3-premium-hole-renderer-2026-11-19` | `88ea04b85e4f` | 0 | `/Users/bob/Documents/Soulanova/Soulanova-Session3-Premium-Map-Renderer-2026-11-18` |
| `release/soulstrength-prod-review-2026-11-07` | `5370208f6b42` | 125 | `/Users/bob/Documents/Soulanova/Soulanova-SoulFuel` |
| `feature/soulfuel-nutrition-foundation-2026-11-09` | `145df29857fb` | 17 | `/Users/bob/Documents/Soulanova/Soulanova-SoulFuel-nutrition-foundation-2026-11-09` |
| `codex/session1-soulfuel-premium-2026-11-19` | `7bfcaa0d5f48` | 0 | `/Users/bob/Documents/Soulanova/Soulanova-SoulFuel-Premium-Mobile-2026-11-19` |
| `detached` | `5370208f6b42` | 0 | `/Users/bob/Documents/Soulanova/Soulanova-SoulFuel-release2-audit` |
| `codex/session3-soulgolf-clean-host-2026-11-13` | `5249abc5d775` | 1 | `/Users/bob/Documents/Soulanova/Soulanova-SoulGolf-Unified-Host-2026-11-13` |
| `codex/tai-chi-final-integration-2026-11-19` | `ab72faab0f7a` | 0 | `/Users/bob/Documents/Soulanova/Soulanova-TaiChi-Final-Integration-2026-11-19` |
| `release/soulstrength-production-2026-11-08` | `6b412af05ed6` | 1 | `/Users/bob/Documents/Soulanova/Soulanova-website-soulstrength-candidate-2026-11-08` |
| `codex/session5-stracka-gps-retest-2026-11-16` | `757298272e7f` | 56 | `/Users/bob/Documents/Soulanova/SoulGolf-Session5-STRACKA-GPS` |

### Local SoulGolf branch comparison against Development branch

“Branch ahead” is the count of commits on that branch not reachable from the agreed Development branch. A branch with unique commits or a dirty worktree must be reconciled before any archive/removal proposal.

| Local branch | HEAD | Branch-ahead commits | Ancestor of Development? |
|---|---|---:|---|
| `codex/build69-watch-round-menu` | `407ab795a045` | 0 | Yes |
| `codex/build76-snapshot-pairing-separation-2026-11-30` | `c811e310414d` | 2 | No |
| `codex/build82-stable-acquisition` | `64b10c1749b5` | 0 | Yes |
| `codex/build101-course-discovery` | `b13c21fc1e2f` | 1 | No |
| `codex/session3-soulgolf-clean-host-2026-11-13` | `5249abc5d775` | 0 | Yes |
| `codex/session5-stracka-gps-retest-2026-11-16` | `757298272e7f` | 349 | No |
| `preview/session3-soulgolf-promotion-2026-11-17` | `149ac53593ab` | 21 | No |

- Local branches `codex/build69-watch-round-menu` and `codex/build82-stable-acquisition` are ancestors of Development and have no registered worktree; they are *possible archive candidates* after owner approval and recovery-backup verification, not deleted.
- `codex/build76-snapshot-pairing-separation-2026-11-30`, `codex/build101-course-discovery`, `preview/session3-soulgolf-promotion-2026-11-17`, and Session 5’s branch have unique commits and must be reviewed/reconciled; no deletion proposal is safe yet.
- The separate roots `/Users/bob/Documents/Soulanova/Soulanova-SoulGolf-Mobile-Integration-2026-11-13` (branch `codex/session3-soulgolf-mobile-beta-2026-11-13`, HEAD `66fb9a7755c6`, clean) and `/Users/bob/Documents/Soulanova/SoulGolf-Build1/integration/{payments-launch,course-explorer}` are not registered worktrees of the shared repository. `payments-launch` has 14 dirty entries and current Supabase source relevance; preserve. `course-explorer` is clean at `14fd86e48c27` but remains unmerged/unevaluated; preserve.
- `/Users/bob/Documents/Soulanova/Soulanova-SoulGolf-Unified-Host-2026-11-13` points to an ancestor branch but has one dirty entry; preserve until reconciled.
- Canonical physical build in the latest handoff is Build 113: iPhone Build 113 installed, Watch last verified on Build 111. No Build 114 acceptance claim is made here.

## Deletion inventory status for owner review

**No deletion is requested yet.** Before seeking approval, Session 3 must combine all session contributions, compare unique/uncommitted files and approved assets, verify the single recovery backup outside active development paths, and check Mac/Drive/GitHub/Vercel/DigitalOcean/Supabase source references. The only initial candidates identified here are the two local ancestor-only branch refs listed above; even those remain untouched pending the consolidated inventory and owner approval. Retain the Git object history for recovery.

## Session 5 work and next steps

- Commit `757298272e7f07a98193fae0ab648856c4b0f18d` adds the default generic signed discovery/acquisition runtime. Focused suite passed 30/30; seven staged source hashes, syntax checks, and gateway import graph passed. It was **not activated/restarted** because its commit is not yet on the agreed Development branch. Session 3 was asked to reconcile it.
- Next: Session 3 integrates current corrections on the authoritative branch; Session 4 identifies the canonical deployed Supabase function sources; Session 1/2 return worktree/assets findings; Session 3 merges their findings and submits the consolidated deletion inventory to the owner. Only after approval should cleanup proceed. For Build 114, derive all mobile and gateway deployment artifacts from commits reachable from the verified Development branch and reject stale/unapproved source revisions.
