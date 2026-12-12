# SoulGolf mobile integration — Session 3

> Current continuation: [independent kit, canonical contract and Session 1 handoff](SESSION3_SOULGOLF_CONTINUATION_2026-11-13.md). The truncated message is resolved; the media integrity test lookup is corrected and the isolated suite now passes 82/82. Earlier findings below are retained as audit history.

**Phase 1 complete; shared-app navigation integration is not safe yet.** No Beta card or playable integrated app is claimed. An isolated candidate and a tested member-storage seam are prepared. The owner's message stops at “Provide a mobile-friendly entry”; the remaining requirements and a stable committed host checkpoint have been requested.

## Isolation and exact sources

- Candidate: `/Users/bob/Documents/Soulanova/Soulanova-SoulGolf-Mobile-Integration-2026-11-13`.
- Branch: `codex/session3-soulgolf-mobile-beta-2026-11-13`.
- Independent shallow clone of the existing committed Build 7 integration branch; base `5370208f6b42ec266f9e362138ec0e20efa318c3`. Origin restored to `https://github.com/Bmalitz6/Soulanova-website.git`. No dirty files, credentials or native build products were copied from an active session.
- Audited Session 4 source: `integration/stracka-course-explorer`, **`bcb9af4f84120fac373d22f87cf17fcbd0660ee6`**, captured at the start of this audit. Session 4 may advance independently. Its repo has no remote configured. Never treat a live-directory import or a changing symlink into Session 4 as a versioned dependency.
- File hashes and dependency comparison: `SOULGOLF_SOURCE_AUDIT_2026-11-13.json`.

## Existing mobile host and base gap

The existing Expo app is `mobile-app/`, entered through `index.ts`/`App.tsx`. Supabase membership is already present. The committed App uses a local `screen` state union and program list; it does not use Expo Router. Current local instructions require Expo Router. Resolve the route contract against the eventual stable host without introducing an unrelated navigator migration during active Yoga work.

The Build 7 and current Chair Yoga mobile working trees have substantial uncommitted changes on the same old commit. The live Chair Yoga tree includes later screens such as Dashboard, Meditation, Tai Chi, SoulStretch and ChairYoga; they are not all represented in the committed base. An unchanged older commit is not evidence that those newer completed programs have been preserved in an integrated binary. No active working-tree changes were imported. Do not replace the host with this candidate or release it as the current mobile app.

The November 10 Build 7 checkpoint is durable and its own report records 72 focused JS / eight Swift scenarios plus typecheck/lint, but it contains tracked/untracked working state rather than a newer committed integrated host. It was inspected by metadata only; no archive, Watch source or environment file was copied. Later historical commit `665fe14` has additional mobile remediation; it was not silently substituted for the currently selected integration branch.

## Reusable SoulGolf implementation

| Component | Reuse boundary / prerequisite |
|---|---|
| `src/components/StrackaCourses.tsx` | Course Explorer with controlled session state, explicit unavailable/error paths, bag/GPS callbacks. Inject an approved client and host member identity; no second app root. |
| `src/components/Bag.tsx` | Existing carry/club UI and async onSave; preserve existing domain validation and honest phone-local wording. |
| `src/domain/*` | Keep existing bag/round/geodesic/map validation, explicit targets and missing-data gates. Do not reimplement STRACKA mapping in Session 3. |
| `src/hooks/useGPS.ts` | Existing foreground permission/watcher/AppState cleanup and stale/accuracy handling. It begins when mounted; route focus and exclusive ownership must prevent Dashboard or SoulWalk conflicts. Synthetic tests are not physical GPS accuracy proof. |
| `src/data/stracka/client.ts` | Uses an owner-started private Mac bridge and temporary owner session code. It is not Soulanova member auth. No provider token goes in the app; no paid/detail endpoint is enabled by this task. |
| `src/storage/local.ts` / `domain/localRepository.ts` | Existing profile/bag/draft/history key is device-global. Member-aware injection is required before mounting in a shared authenticated app. |
| `src/storage/library.ts` | Course pointer index is also global; exclude licensed payloads and adapt member/lifetime policy. |
| `assets/premium/*`, `src/theme/*` | Reuse existing assets with their notices/source receipts; no new generated/purchased imagery. |

The captured mapping implementation contains explicit review/retention gates. Current provider geometry, imagery, green targets and on-course iPhone readiness must not be described as verified merely because generic/synthetic parsers pass. Leave absent data unavailable. Session 4 owns that verification and all provider/GPS changes.

## Safest integration design

Use **one canonical versioned feature package/export from the committed SoulGolf source**, consumed by both its standalone app and Soulanova. Keep existing component/domain relative paths within that package. Session 3 supplies a thin host adapter; do not copy the standalone `App.tsx` (it owns global status, BackHandler, navigation, location and device-wide storage). Do not build a parallel Course Explorer, Bag or geometry engine.

Proposed host seam, not an existing API: verified member + scoped storage + approved provider client + active/focused lifecycle + `onBack`. Session 4 needs a committed embeddable export or an agreed immutable package handoff; no source package or remote URL is invented here. Do not link Metro to its changing active checkout. No package dependency is installed in this audit.

Host changes, when safe: add one SoulGolf program card marked **Beta**, a mobile entry/Back path consistent with the host's committed routing, and access to Course Explorer/My Golf Bag/foreground GPS. Reuse existing Supabase membership; reset transient requests/GPS and discard stale member results on account change. Keep provider entitlement and local/cloud disclosures explicit. Mount no location watcher while SoulGolf is inactive.

Shared dependencies already match: Expo `~58.0.21`, React `19.3.0`, React Native `0.88.1`, AsyncStorage `2.2.0`, Expo Location `~58.0.20`, SVG `15.16.0`, Expo Status Bar `~58.0.4`. No version changes are currently indicated. Keep the host app identity, native targets, HealthKit/Watch code and existing background-location configuration. **Do not copy SoulGolf's standalone app.json/background-location restrictions over SoulWalk's configuration.** Expo SDK 58 reference was consulted: https://docs.expo.dev/versions/v58.0.0/ .

## Preparatory code implemented, not mounted

`mobile-app/soulgolf/memberStorage.ts` wraps an injected store for the two existing canonical profile/index keys. It requires a valid member ID plus host-provided verified-member/current-account callbacks before and after each operation. It namespaces keys, serializes writes, verifies readback, rejects stale/anonymous/switched access and supports invalidation. A write already issued can finish only in the original member namespace; switching cannot redirect it to the next member and success is not confirmed after invalidation. Existing standalone keys are never read, migrated, overwritten or deleted.

This is app-level browser/device storage separation, **not encryption, cloud sync, a new backend, real RLS proof or authorization to retain provider data**. The wrapper does not authenticate independently or fabricate identities. It has no callers in the app yet. The existing `createLocalRepository(storage)` can consume this seam once the canonical package is exported; the current standalone library storage also needs injection rather than a second rewritten repository.

## Actual validation

- New integration storage fixtures: **5/5 PASS** (account namespace separation, preservation, anonymous/signout failure, mid-read account change, readback failure, invalidation/key rejection).
- Pinned SoulGolf domain tests: **19/19 PASS** from an isolated archive of committed source (bag, local profile and mocked GPS lifecycle). No provider, GPS sensor or database requests.
- Isolated host TypeScript `--noEmit`: **PASS**, including the new adapter.
- New adapter ESLint using the existing Expo flat preset through a scratch config: **PASS**.
- Unchanged committed host suite: **60 PASS / 1 FAIL / 0 skipped**. Failure is its existing percent-encoded Strength media filename lookup; no media was substituted or duplicated to hide it.
- Full host lint: **BLOCKED** because this committed base lacks ESLint flat configuration. No unrelated baseline fixes or package updates were performed.
- No simulator/native build, device acceptance, live account save, provider lookup, paid resource, EAS/OTA publication or app install occurred. Metro 8081/8082 were not started, stopped or reconfigured.

## Before Phase 2 can proceed

1. Obtain the complete truncated owner requirements and the committed integrated mobile checkpoint that preserves current completed programs and fits Session 1's Yoga handoff. Do not copy active dirty state or cherry-pick unfinished work.
2. Pin/review Session 4's completed embeddable feature/package handoff and keep its provider/data gates intact. Confirm member-scoped storage, route focus/GPS ownership and bridge/device reachability contracts.
3. Apply only the minimal host card/route adapter to the agreed baseline, then validate member switching, storage errors, permission denial, focus/background/disposal, Back behavior, phone layouts and all existing program regressions. Resolve the baseline media/lint issues without unapproved content substitutions.

No other session was contacted/interrupted or modified. Shared-source inspections were read-only. Production website/auth release remains a separate task and was not changed.
