# Session 3 — Stony Ford Course Browsing and V3 Snapshot Check

Date: 2026-11-29

## Source and regression coverage

- Approved mobile source branch: `codex/build69-watch-round-menu`.
- The source already contains `8274ce3` (register a newly created course round before marking it Watch-ready) and `cd56428` (preserve the active course round while browsing tee/course details), plus Build 71's `bc671b3` pairing and snapshot-schema corrections.
- Added a regression in `tests/individualHoleScoring.test.mjs` for the exact sequence: resume existing Stony Ford White at account revision 8 → READY → execute the real member-course `preview` flow → return to Courses → reread and remain READY at revision 8 without registering again.
- The same test separately starts a new tee round and proves it stays NOT READY until the authenticated round-start callback returns revision 1; the saved/read-back round then becomes READY. No member data or provider is used by these fixtures.

## Validation

- Focused round, readiness, native snapshot-gate, native failure mapping, V3 coordinator and Watch receiver tests: **36/36 passed**.
- `npx tsc --noEmit`: passed.
- `git diff --check`: passed.
- No gateway route was opened, no provider request was made, and no device app/cache was modified.

## V3 local snapshot result

- The source path records `cache_snapshot_verified` only after `deviceCacheWatchV3Snapshot` returns a digest and the V3 coordinator confirms the digest and current selection. The native reader requires the existing encrypted member-bound cache, original signed permission/acquisition/access evidence, exact selected course/tee, 18 valid hole identities/facts, live expiry and paired-Watch binding.
- The repository has no physical signed Stony Ford encrypted cache artifact; the checked-in mapped illustration is not that evidence. Existing Swift tests cover pinned access/pairing/source-unit constraints and the Watch signed-packet verifier, but do not prove that the owner's encrypted device cache passes the complete native `snapshot(read:)` path.
- Read-only CoreDevice inspection found the approved iPhone UDID `00008160-00127D3E3690000A`, but its state/tunnel was unavailable (`state: unavailable`, `tunnelState: unavailable`). Therefore no current physical diagnostic was readable and no fresh `cache_snapshot_verified` event can be claimed.
- Result: passive-browse regression is covered and passes in source; **real Stony Ford local snapshot acceptance remains unverified**, so the client is **not yet ready to open the licensed authorization test**. Minimum next step is reconnect the existing iPhone so the owner-only Watch Authorization Request diagnostic can read the current local snapshot; do not activate V3 routes until it reports `cache_snapshot_verified`.

No archive was created: the source correction commits were already integrated, this change is regression coverage only, and the required real-cache snapshot acceptance did not pass or become observable. No physical installation was performed.
