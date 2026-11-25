# Session 3 — Watch direct-cache V3 integration checkpoint

Date: 2026-11-25

## Implemented in this checkpoint

- Commit `46df764075a4079a46c8f54973bc9dfe4d6d7482` adds `soulgolf/directCacheWatchV3.ts` and focused contract tests.
- The JS contract core parses the exact V3 metadata authorization envelope, validates exact keys, member/phone/Watch/pair/round/course/tee/source bindings, revisions, all expiry bounds, and required volatile/no-server-persistence/provider-request flags.
- The orchestrator is owner-field Development only and explicitly default-off. It requires native challenge, signing, issuer, pinned authorization verification, and cache-bound direct sender methods. It never supplies course rows to the issuer or sender from JavaScript.
- The existing Session 5 V2 round18 issuer remains disabled; it is not reused for real data.

## Validation

- New V3 focused tests: 5/5 passed.
- Existing V2 round18 + V2 scorecard regression tests: 10/10 passed (combined selected suite 15/15).
- Full mobile Node suite: 1051/1051 passed.
- `npx tsc --noEmit --pretty false`: passed.
- `npx expo lint .`: passed.
- `git diff --check`: passed before commit.
- No native V3 code, Xcode archive, device installation, issuer deployment, provider call, or licensed transfer was performed.

## Confirmed integration blockers

1. Session 5 commit `52fa639ecc3e357b0466a987ef2a3614a62bacb1` disables the row-relay round18 issuer but contains no metadata-only V3 challenge/authorization route or final request/response proof schema.
2. Session 4 confirms no final V3 HTTP contract/route is available. The existing Session 4 round18 sequence contract `dd9a8e8d9f6200d429889f80af4b3b8eb33aeff6` is not the V3 metadata-only issuer interface.
3. Existing native Session 3 bridges expose V1/V2 proof and V2 Watch send methods only. The new native V3 challenge/proof/signature-verification/cache-snapshot/Watch send methods and a Watch V3 receiver have not been implemented because the server challenge schema and phone proof format are unspecified.
4. The V3 authorization payload contains only `phoneCertificateSHA256`; the Watch-side contract does not specify how the paired iPhone certificate is securely available to verify `phoneProof`. Current Watch pairing storage exposes its own Watch key/binding, not the enrolled iPhone certificate. Session 4/5 must specify whether the signed authorization carries the enrolled phone certificate/public key or the pairing flow provides a signed local certificate binding.
5. Development metadata issuer readiness and atomic V3 sequence reservation are not established; no real transfer flag is enabled.

## Candidate/build state

Earlier in this same workstream, Build 53 archive `/private/tmp/Soulanova-OwnerField-SoulFuel-HomeNutrition-Build53-a1fa92e.xcarchive` was verified for Home/SoulFuel commit `a1fa92e5b6c457a96e755984c950b62beaadf24f`, but it does not contain commit `46df764` and is not a V3 candidate. It remains uninstalled and requires separate owner approval.

No new archive is claimed here: the V3 client is not connected to native methods or a Watch receiver, and building now would not provide the requested native transfer feature.

## Required next actions

- Session 5: commit the V3 issuer endpoint contract, including challenge request/response, digest-only proof schema, final signed response and how the paired phone certificate is bound/available on Watch.
- Session 4: provide the exact Development metadata-only V3 route/context adapter, active round/pair/source lookup, and atomic one-use sequence API; confirm no licensed row fields are accepted or returned.
- Session 3: implement native cache-derived digest/challenge proof with the existing Secure Enclave identity; implement pinned V3 authorization verification; add native direct reachable-only `WCSession.sendMessage`; implement a volatile Watch V3 receiver and connect accepted rows to the existing scoring UI; then run native signature/replay/expiry/reconnection tests and prepare one signed Development archive.

Licensed transfer remains disabled. No app data, pairing, cache, Production, backend, provider allowance or device state was changed.
