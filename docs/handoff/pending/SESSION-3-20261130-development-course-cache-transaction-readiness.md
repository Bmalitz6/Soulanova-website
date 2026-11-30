# SESSION 3 — Development course acquisition/cache transaction readiness

**Timestamp:** 2026-11-30 02:53 UTC
**Status:** Pending canonical incorporation; canonical shared lock exists and was not taken.
**Canonical base SHA-256:** `c7e23c18fed2f2e2f43862513e02ab7a78520fb928d204cda0b372a93341db4f`
**Session 3 worktree:** `/private/tmp/Soulanova-Build69-Source-c32630e`
**Branch / HEAD:** `codex/build76-snapshot-pairing-separation-2026-11-30` / `3b2f88bfc75cac40f0827baf72d1152290883f7f`

## Readiness result

**NO-GO for Build 78 approval today.** No Development routes, database state, Production, provider balance, or physical device was changed. No STRACKA/provider call was made. The old encrypted Stony Ford cache remains authoritative.

## Findings across Sessions 3–5

- **Session 3 mobile:** the normal Stony Ford cache open uses the separate V2 Supabase read decision. That path leaves the V1 signed cache permission/access unavailable to the current device-cache commit. Native `deviceCacheCommit` is compiled only for `DEBUG`; owner-field Release rejects it. The owner-field Release host also mounts cache-only geometry instead of the complete-course acquisition gateway. The complete-course native prepare/receive/status and course-policy reader are Debug-only. Existing normalization uses the reviewed `normalizeCompleteCourse` path and the received raw bytes are cleared after normalization.
- **Session 5 contract:** V1 permission and acquisition/access envelopes are signed by the enrolled Development CA. The local Stony Ford permission is expired (request window ended Nov 19). The local listener config is `watchDirectV3Only:true`, which omits `/session5/course-cache-access`; the normal listener can expose that read-only V1 route while V3 flags remain off, but no such route was activated. A new valid signed permission must be prepared for the actual policy, source association, native commit and owner/device binding; no permission was issued.
- **Session 4 backend:** existing `soulgolf-course-cache-access` supports only `challenge` and `authorize`; it does not register new cache hashes. No binding revision/update RPC exists. Session 4 contract proposal is committed at `c49b635742aaa68beccf8b1236978221b43b415c`, file `docs/mobile-integration/SESSION4_DEVICE_CACHE_BINDING_CAS_UPDATE_CONTRACT_2026-11-29.md`. It specifies challenge, native staging/full candidate readback, Secure Enclave proof, metadata-only atomic CAS, authenticated readback and forward recovery. This is documentation only; no endpoint, migration or database update exists.
- **Session 5 verifier coordination:** Session 5 recommended a server-side pure verifier over exact decoded signed payload bytes for V1 Permission/Acquisition/Access, bound to an independently pinned Development CA DER/SHA and enrolled device row. Never accept a caller-supplied CA or `verified` boolean. Current enrollment schema lacks CA/profile fingerprint linkage; Session 4 is preparing source-only implementation and synthetic tests after this contract handoff. Real verification still requires the approved per-enrollment trust artifact.

## Cache preservation / transaction safety

Existing encrypted cache commit validates V1 permission/access/acquisition, hashes and expiry, AES-GCM seals the payload, and uses an atomic file write. However, it cannot meet the requested full transaction by itself. A simple write would precede the missing server metadata CAS/readback. Do not enable this path in owner-field Release until the staged-candidate protocol is integrated: old cache remains in place while candidate is staged and read back; metadata is promoted only by a replay-protected CAS; V2 readback must match the candidate revision/hash; only then activate the candidate, retaining recovery state. A post-commit lost response must recover idempotently; never roll server metadata backward or reactivate stale licensed data.

## Regression suite and environmental fixtures

- Full mobile suite: **1,140/1,140 passed**, 0 failed, 0 skipped. Initial four failures were environmental: missing sibling Session 5 checkout/media paths. Verified existing checkouts were confirmed to contain the test-pinned Git commits and approved meditation assets. Temporary symlinks under `/private/tmp` restored those exact fixture paths; no test or source file was edited to suppress failures.
- TypeScript: `npx tsc --noEmit` passed.
- Expo lint: passed with one existing warning (`tests/individualHoleScoring.test.mjs:92`, unused `selected`).
- Existing native test harnesses compiled and exercised Swift cache/snapshot/receipt validators as part of the full suite. This does not prove physical cache acquisition or server CAS.
- `git diff --check` passed; source worktree contains no tracked modifications from this status review. Existing untracked `mobile-app/node_modules` and `supabase/.temp/` were not staged.

## Remaining implementation and release gates

1. Session 4 source-only verifier, additive Development migration/RPC and challenge/commit handlers, with synthetic signature/replay/idempotency/CAS/concurrency/recovery tests. No deployment.
2. Session 5 exact per-enrollment Development CA trust artifact and fresh, correctly bound V1 signed permission; current permission is expired.
3. Session 3 owner-field Release bridge/gates for native V1 proof handoff and staged encrypted candidate transaction; change only behind owner-field + exact Development project/owner checks, leaving Production disabled.
4. Register metadata only after candidate full local verification; retrieve/verify authenticated V2 readback; activate new file only after matching revision/hash; retain previous file for safe recovery.
5. Integrate against source-only synthetic fixtures. Then owner review of all three session changes and a separate Build 78 approval. No archive or installation is claimed here.

## Required owner test after Build 78 is separately approved

1. On owner-field Development Release, sign in normally and select Stony Ford White.
2. Use the approved acquisition action only after the exact signed V1 permission is present; do not retry automatically.
3. Confirm source response → bounded normalization → staged encrypted write → full local readback → metadata-only CAS → V2 readback of matching revision/hash → atomic activation.
4. Confirm previous encrypted cache remains available through all pre-commit failure cases and that a rejected or interrupted transaction does not replace it.
5. Only after independent local cache verification and separate renewed owner authorization may a Watch V3 delivery test occur. Keep V3 routes closed throughout this cache transaction milestone.

No owner credentials, private signing keys, signed provider payload, course geometry, account tokens or other secrets were written to this handoff.
