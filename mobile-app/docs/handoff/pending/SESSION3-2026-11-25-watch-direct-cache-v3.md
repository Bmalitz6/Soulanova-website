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

## Native V3 implementation and clean archive — final checkpoint

Date: 2026-11-25

The implementation-only checkpoint above is superseded by the integrated native work below. The original signed V2 cache records are still required at runtime; no synthetic evidence was promoted as real cache evidence.

### Implementation

- Source commit: `df1f7c893e47c5b2f6b625d701f0fcddcc74d186` (`Implement gated SoulGolf Watch direct-cache V3`).
- Integrated Session 5 contract `SESSION5_SESSION3_SESSION4_WATCH_DIRECT_CACHE_V3_HTTP_CONTRACT_2026-11-25.md`, Session 5 compatibility commit `35b1c5f8cd58b435972412d5423c8f3ab5a38e6a`, and the finalized Session 4 sequence/context interfaces referenced by Session 5 commit `4b3f6a144e509c89e5b901fec633e138ad637651`.
- Native V3 validates the already-cached V2 `signedDecision` with the approved V2 signer, retains the exact original V2 permission/acquisition/access envelopes, derives the ordered 18-hole digest from the verified device-local cache, signs the challenge with the existing enrolled Secure Enclave identity, and sends metadata/digests only to the owner-local mTLS issuer. It never posts hole/course rows to the issuer or Supabase.
- After signed authorization verification, the iPhone sends the authorized 18-hole payload only over reachable `WCSession.sendMessage`. The Watch verifies the pinned Development issuer and phone certificate, certificate DER hash, proof/context bindings, expiry, sequence/replay state and recomputed digest. Accepted course data is volatile in-memory state only.
- The previous backend course-row relay remains unused. Existing score journals, round flows, pairing, and SoulFuel code were not reset or modified by this change.
- Both JS and native V3 gates remain **OFF** in the owner-field archive. Licensed V2 transfer also remains **OFF**. This prevents activation before the local issuer and physical source evidence are available.

### Validation and Build 54 candidate

- Full mobile suite, serial run: **1055/1055 passed**. A first parallel run collided in a shared temporary native-test harness; isolated V3 tests and the serial full run passed.
- Focused native V3 signature/transport tests: **39/39 passed** in the focused suite; standalone signed receiver harness passed. TypeScript, Expo lint and `git diff --check` passed.
- Clean Release archive built from Git snapshot of exactly `df1f7c893e47c5b2f6b625d701f0fcddcc74d186`; concurrent Daily Inspiration working-tree changes were excluded.
- Archive: `/private/tmp/Soulanova-OwnerField-SoulGolf-DirectCacheV3-Build54-df1f7c8-clean.xcarchive`.
- Manifest: `/private/tmp/Soulanova-OwnerField-SoulGolf-DirectCacheV3-Build54-df1f7c8-clean-feature-manifest.json` (SHA-256 `9e8ecc480815bfc1913a8d1bf41197ae7b8571fdf3a89097662e18e51602395e`). Archive Info.plist SHA-256 `c50e8c4621bd4b59a452413f1a27d779bbc5dde0494858f191cf01daffb99ef2`.
- iPhone `com.soulanova.wellness` / Watch `com.soulanova.wellness.watchkitapp`; both version `1.0.0`, build `54`. Both signatures passed `codesign --verify --deep --strict`, same Apple Development identity/team `3TYC2X852W`; HealthKit and development `get-task-allow` entitlements are present. Embedded Watch receiver commit matches the source commit. Supabase Development configuration postflight passed with values withheld. V3 and licensed Watch feature keys are `NO` in both targets.
- The earlier archive created from the dirty live worktree, `/private/tmp/Soulanova-OwnerField-SoulGolf-DirectCacheV3-Build54-df1f7c8.xcarchive`, is superseded by the clean-snapshot archive above and should not be installed.
- Xcode archive succeeded. It emitted existing Swift actor-isolation/concurrency and dependency deprecation/script-phase warnings; no compile or signing failures.
- No installation, backend deployment/activation, provider request, credit use, data reset, pairing reset, or Production change occurred.

### Actual-cache and physical acceptance blockers

- This run could not read the owner's live encrypted iPhone cache or its retained signed envelopes. The installed app's protected cache and Secure Enclave identity are not available as readable host files, and no V3 bridge was invoked on a device. Therefore the original V2 permission, acquisition and access signatures have **not** been verified against the owner's actual records in this run. Synthetic key fixtures validate code behavior only; they do not stand in for that evidence.
- The owner-local TLS 8449 V3 route is documented as implemented but disabled unless its private Development configuration is reviewed and enabled. This run did not enable it, change secrets, or deploy anything. No real challenge, signed authorization, Watch message, or physical Stony Ford display has been verified.
- The clean Build 54 archive is a Development implementation candidate only, not an activated or physically accepted transfer. A separate owner-approved installation is required before device validation; route/config activation requires its own authorization. Once allowed, the native cache snapshot path must validate all three original signed envelopes with their respective pins and report sanitized hashes/stages before challenge issuance.

### Next actions

1. Owner installs the exact clean Build 54 archive only after separate approval, preserving the existing app containers and pairing.
2. Use the new native V3 snapshot diagnostic on the physical iPhone to confirm all original signed V2 records, pins, member/course/installation binding, expiry and 18-hole digest; export only sanitized verification status/hashes.
3. Separately review/enable the owner-local Development mTLS route and required Session 4 sequence/context configuration. Keep Production and the obsolete row relay untouched.
4. Enable V3 only in that specifically designated owner Development configuration after route and cache evidence pass; then perform one physical paired-Watch transfer and verify volatile display and expiry/account invalidation.

## Build 55 — explicit Development V3 field candidate

Date: 2026-11-25

### Configuration and source

- V3 native implementation: `df1f7c893e47c5b2f6b625d701f0fcddcc74d186`.
- Candidate/configuration commit: `583abafd7b2148f52eb35f541a1689c473c7f839` (`Gate SoulGolf direct-cache V3 in owner Development build`).
- Session 5 runtime readiness and V3 contract were read. Session 5's latest offline readiness update reports the Development listener is **not** running; current readiness is **NOT READY TO ACTIVATE**. Session 5 has prepared ignored mode-0600 private V3 config, credential and signer-pin files with enablement false; in-memory route preparation passed without network. The normal runner preflight still fails closed because the local v1 account-status review is expired, and no approved refresh/projection contract is available. No runtime was started or activated here.
- Owner archive wrapper now defaults to V3 disabled. Only exact `SOULGOLF_OWNER_FIELD_DIRECT_CACHE_V3=enabled` sets both the JS gate and native app/Watch Info.plist gates to enabled. `disabled` or unset yields off; any other value fails preflight. The wrapper enforces the owner Development environment and the owner-field compilation marker. The commercial Production configuration does not use this opt-in path; native cache operations remain owner-field compiled and require the Development gate.
- The archive postflight compares both app-target V3 plist flags to the explicit opt-in, checks a bundle-specific V3 marker and protocol, and verifies that the iPhone plist contains exactly the approved existing V2 signer pin/environment. The V2 restore path accepts only signatures matching the pinned public key and signed `signerKeyId`; a regression test now signs an otherwise valid V2 decision with an unmatched claimed signer ID and verifies rejection.

### Tests and archive

- Full mobile suite: **1057/1057 passed** serially.
- Focused V3 and build-configuration tests: **17/17 passed**.
- Native cache harness passed for both owner-field Development and commercial Release, including pinned signer/signature, wrong/mismatched signer ID, member/device binding and fail-closed pin behavior.
- `npx tsc --noEmit --pretty false`, `npm run lint -- --no-cache`, Development owner preflight with default-off and explicit opt-in, and `git diff --check` passed.
- Signed archive: `/private/tmp/Soulanova-OwnerField-SoulGolf-DirectCacheV3-Build55-583abaf.xcarchive`.
- Feature manifest: `/private/tmp/Soulanova-OwnerField-SoulGolf-DirectCacheV3-Build55-583abaf-feature-manifest.json`, SHA-256 `ff1563d56b46b2954650e0260d69632600e9c40e9fe6ea5c78ffdc8d6d16401d`.
- Archive Info.plist SHA-256 `ce78cc7b148221648c36f1c56743e3ce70d090dc07e0c2dbcf349e8450dabeca`; embedded JS SHA-256 `721ba368b24495fc6a307bab663b814f428f7b5051a9e2e24bcf58c98721fb92`; iPhone executable SHA-256 `8523e02edd7723a08b2589df7de90ee0454c01d674a3b8b147e093e141f35782`; Watch executable SHA-256 `3c83dc42fb5f75f5e7e5126b53eff8f3443b2db1fc8c5ee62e0fca4adebf38eb`.
- iPhone `com.soulanova.wellness` and Watch `com.soulanova.wellness.watchkitapp` both version 1.0.0/build 55, signed by the existing Apple Development identity/team `3TYC2X852W`. Strict deep signature verification passed; Development Supabase config, exact approved V2 signer pin, Watch receiver commit `583abaf…`, and matching V3 gate values passed postflight. V3 is `YES` in this owner-field archive. Licensed V2 and derived Watch gates are `NO` in both targets. Watch data is volatile; no backend course-row transfer is used.
- Xcode emitted existing Swift concurrency/actor-isolation and dependency deprecation/script-phase warnings, without compile or signing failures.
- No application installation, service/API request, listener startup, provider request, credit use, backend activation/deployment, cache or data change, pairing reset, or Production action occurred.

### Remaining real-device/service gates

1. Session 5's runbook says no TCP 8449 listener is running. Its current V3 private configuration and required credential/source-pin paths are absent. The local account-status review has expired and needs current management-controlled Development refresh before runtime preparation. This task did not alter or refresh it.
2. The actual Stony Ford encrypted phone cache and exact original signed permission/acquisition/V2 access envelopes were not readable from the host; the installed app is not this Build 55 bridge. Accordingly, their real signatures, pin/key ID, binding, validity and 18-hole digest are **not verified** by this build. The tests use synthetic fixtures only, not as replacement evidence.
3. Build 55 has not been installed, and no V3 challenge/authorization or Watch transfer was attempted. Separate installation and service/runtime approvals remain necessary. Do not interpret an enabled but uninstalled candidate as real-data acceptance.

Next: Session 4 must provide an approved authoritative refresh/projection for the expired local account-status v1 record or revise that obsolete runtime gate; no timestamp/expiry may be invented. Then re-run Session 5's offline V3 preflight with its protected default-off config. After separate owner approvals for service activation and installation, install Build 55 in place, validate the untouched phone-held signed envelopes through the native cache snapshot, and only if all source/context checks pass perform one authorized direct Watch transfer. Keep Production and provider retrieval untouched.


### Session 5 latest offline readiness correction — 2026-11-25 20:34 UTC

Session 5 has since prepared the ignored mode-0600 V3 server config, adapter credentials and V2 access signer-pin file, all still `enabled=false` / `ownerApproved=false`. Its in-memory enabled runtime preparation passes format/module-export checks but makes no network calls and invokes no route. The normal runner `--check` remains blocked at `CACHE_TRUSTED_ACCOUNT_REVIEW_REQUIRED` due the expired local account-state record. Session 5 found no approved mechanism to refresh that record; Session 4 must supply a trusted projection/refresh or update the runtime to use current authoritative context. No port 8449 listener is present. The prepared pin was compared to the Build 54 embedded public pin but not to the phone-held signed V2 decision's `signerKeyId`, because the actual envelope remains unavailable on host. These corrections supersede the earlier note that the private V3 config/pin files were missing; real cache and physical transfer remain unverified.
