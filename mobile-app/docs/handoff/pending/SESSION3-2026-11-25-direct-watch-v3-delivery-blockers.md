# Session 3 — Direct iPhone-to-Watch V3 delivery checkpoint

Date: 2026-11-25

## Requested outcome

Implement direct, reachable-only delivery from the existing authorized iPhone course cache to the paired Apple Watch using Session 5's metadata-only V3 authorization. Keep course rows off Supabase and out of persistent Watch storage. No provider request, deployment, installation, reset, or Production operation was performed.

## Source review and implementation status

- The iPhone cache is encrypted and member/installation partitioned in `SoulGolfDeviceCourseCache`. A verified `Read` supplies the signed permission and acquisition envelopes, normalized cached bytes, original fetch/expiry, and the current cache selection. The Stony Ford open path separately verifies the Development `soulgolf-course-cache-access` V2 signed decision against its configured pin before returning cache rows to the existing iPhone UI.
- The current `Permission` type has no attribution evidence digest. Its historical owner-evidence reference is not attribution evidence and cannot be converted into a digest. Session 5's source verifier and Session 4's V3 issuer require a real signed `attributionSourceEvidenceSHA256`.
- The current Stony Ford cloud-cache access envelope is `soulgolf.course-cache-access.v2`. Session 5's V3 request/source verifier expects the separately signed `soulgolf.course-cache-access.v1` source access envelope. The cache's V2 access decision cannot be relabeled or re-signed as V1.
- `mobile-app/soulgolf/directCacheWatchV3.ts` is a default-off orchestration/authorization validator. Its five native V3 methods are not implemented or exported by `SoulGolfTransientModule`; no V3 sender is wired to active-round selection. The current WatchConnectivity session owner has synthetic/V2 handlers but no V3 receiver.
- The exact V3 receiver trust input is incomplete: the authorization binds `phoneCertificateSHA256`, but its signed payload does not carry phone certificate/public-key material, and the existing Watch pairing installation record contains Watch identity/proof, not the enrolled iPhone certificate. The issuer contract requires Watch verification of the phone proof against the enrolled certificate, so this cannot be replaced with an untrusted key carried beside the phone proof.
- Session 4's direct V3 core is metadata-only and default-off; it reserves sequence metadata but the route is not wired/deployed. Session 5 confirms the route is not currently integrated and the existing signed source permission lacks attribution evidence. Session 4's latest implementation references are `dd9a8e8d9f6200d429889f80af4b3b8eb33aeff6` and documentation `8a444bc26bdcc9486c1a974fe3d5c401b2fd3d81`; its focused suite was reported 36/36. Session 5 confirms its source-attribution blocker; no activation or deployment occurred.
- Owner's written provider clarification permits direct ephemeral paired-Watch sharing. It resolves that sharing-right question only; it does not create the signed attribution/source-access envelopes required by the V3 trust chain.

## Validation

Read-only source review only; no source files were changed in this checkpoint. Focused mobile regressions passed:

`node --test tests/soulgolfDirectCacheWatchV3.test.mjs tests/licensedWatchScorecardV2.test.mjs tests/soulgolfWatchRound18Receiver.test.mjs` — **12/12 passed**.

These tests validate the existing synthetic V3 authorization parser and existing V2 receiver paths. They do not establish native V3 bridge implementation, signed source evidence, hosted issuer readiness, Watch V3 reception, or physical delivery. No signed Development archive was created because the requested V3 path is not implemented and the authorized source proof inputs are absent.

## Exact prerequisites for implementation and physical acceptance

1. Source owner supplies a new valid signed cache permission containing the source-attribution evidence digest, or a separately signed attribution envelope that the Session 5/4 verifiers accept. Do not make another STRACKA request to obtain it.
2. Session 5 wires and tests the exact V3 HTTP route against Session 4's metadata-only adapter and sequence store, with explicit owner authorization before Development activation/deployment.
3. Session 4/5 specify an issuer-verifiable way for the Watch receiver to authenticate the enrolled phone certificate/public key and verify the V3 phone proof, without an untrusted key substitution or a schema change made locally by Session 3.
4. Session 3 then implements the native cache-bound V3 challenge/proof/authorization client, pinned authorization verification, reachable-only `WCSession.sendMessage` sender and volatile Watch receiver; synthetic contract tests precede any real-data flag activation.
5. Re-read the existing cache and paired-device identity on the actual iPhone/Watch, then perform physical display acceptance only after the above contracts and signed evidence validate. No queueing or background course transfer.

## Safety and disposition

No cache rows or credentials entered issuer requests. No licensed data was sent to Watch. Existing pairing, scores, cache, and app installations were not touched. Real V3 transfer remains fail-closed and disabled. Build 54 remains the last verified archive; it does not contain a native V3 implementation. A new signed candidate is not ready until the prerequisites above are resolved and Session 3's implementation/tests/native compilation pass.
