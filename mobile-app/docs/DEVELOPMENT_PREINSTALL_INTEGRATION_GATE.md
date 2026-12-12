# Development pre-install integration gate — Build 97+

## Mandatory policy

Every signed Development iPhone/Watch candidate must pass an automated check against the currently deployed Development service **before installation**. Archive success, unit tests, and source review are necessary inputs but do not prove that the installed client matches the hosted descriptor or that cache access and Watch delivery are configured.

The mobile release step creates a deterministic candidate package from the signed archive/review, then Session 5 evaluates that same package on the Development host. This removes hand-copied build, source, policy, or pin hashes.

The current producer entry point is `developer/session5/preinstall-readiness.mjs` (commit `9d531d72d6f6b274cbe59709eddc77c717936149`):

```sh
SOULGOLF_GATEWAY_CONFIG=/var/lib/soulgolf-dev/synthetic.json \
node developer/session5/preinstall-readiness.mjs --preinstall-readiness --json \
  --candidate-manifest <generated-candidate-manifest.json>
```

The producer must be read-only. It must run the existing signed-profile, signed-descriptor, source-pin, cache-access, and Watch V3 preflight validators directly; it must not call `prepareOwnerCompleteCourseHandlers` because that routine creates ledger directories. It must report route readiness separately from route activation. It must cause zero provider requests, zero credit use, no descriptor mutation, and no route activation. Output is exactly one machine-readable JSON receipt on stdout; operational detail goes to stderr and secrets, member PII, course rows, certificates, tokens, file-system private paths, and geometry are omitted.

## Receipt contracts

Schema: `soulgolf.development.preinstall-readiness.v1`.

The exact schema is enforced by `tools/preinstall-integration-gate.mjs`. It binds:

- Development project and stable origin, observation time, and short `validUntil` window.
- Candidate Build number, source commit and Git tree object ID, signed archive and feature-manifest hashes, iPhone and Watch bundle IDs, both native integration commits, association digest, membership rule, and static-review digest.
- Descriptor presence, signature validity, schema/activation state, SHA-256 identity, matching native/source-review/association/membership fields, expiry, and recomputed `sourcePins` plus `sourcePinSetSHA256`.
- Cache-access config signature, prepared handler, exact function/project/registration and replacement contract hashes, and JWT verification.
- Direct Watch V3 configuration and prepared handler, plus its observed route flags. The stable Development service mounts the reviewed handler continuously; the legacy `enabled` and `ownerApproved` flags do not substitute for per-request authentication. `recipientBindingStatus` must confirm recipient binding is enforced by the verified handler. Installation readiness does not issue an authorization or transfer. The recipient, round, membership and course grant are rechecked when an actual delivery request occurs.
- Acquisition/cache/Watch handler readiness, separated from any route-control flags. A passing gate never changes flags, opens a listener, or grants a course permission. Route readiness means the authenticated handler/config is present; it is not a license grant.
- Active-process/config-freshness observations, side-effect counters, and the producer's GO/blocker result.

The source-pin map is safe to disclose because it contains source filenames and SHA-256 digests only. Its set digest is SHA-256 of UTF-8 `JSON.stringify` over the map with lexicographically sorted keys. Session 5 must compare that recomputed set with the currently signed descriptor and deployed service code. The descriptor must bind the exact candidate's native commit, review digest, association digest and membership rule. The cache-access registration/replacement hashes are fixed in the client validator.

### V2 member-course candidate readiness

V2 candidates use `soulgolf.development.v2-candidate-readiness.v1`. The producer binds Build, source/tree/archive/feature-manifest and review payload/signature hashes to the generated candidate package and verifies the deployed V2 handler contract. The local evaluator requires a fresh receipt for the exact candidate, active Development service health, V2 acquisition/course-status/cache-access handler readiness, bearer Supabase JWT authentication, member identity derived from the JWT, per-request entitlement and signed server-held course permission enforcement, one-use request IDs, and no server persistence of course bodies.

The signed source receipt binds member, public course identity, request ID, body hash, expiry and permitted direct paired-device volatile display. The iOS cache uses device-only AES-GCM key material, file protection, member/course associated data, and verifies receipt/body hashes on open. V2 Watch transport is native direct paired `WCSession`; the phone reopens and verifies the cache/receipt, challenges the paired recipient, and sends only when reachable. V3 server Watch authorization is not a V2 prerequisite. Licensed course facts remain volatile on Watch. Round synchronization is member scoped and uses expected-revision compare-and-set.

### Signed-discovery V2 candidates

For the generic acquisition handler, run `node developer/session5/preinstall-v2-signed-discovery.mjs <archive> <feature-manifest> <review-payload> <review-signature> <verified-candidate> <readiness-output>` from the repository. It reads the live gateway over the existing pinned Development SSH connection, checks HTTPS health, and verifies the Development Supabase functions and reviewed round-sync source. Only case-specific artifacts are passed as arguments. The producer makes zero provider or member authorization requests and writes the resulting receipt locally.

Use that receipt with the same artifacts and the normal `npm run preinstall:development` command. The signed-discovery contract requires `discoveryReceipt`, `publicId`, and `requestId`. The receipt signature, member, selected PublicId and expiration are checked at runtime. The gate rejects legacy readiness evidence for a signed-discovery candidate and matches the installed runtime hashes against the signed review.

A V2 install GO proves only that the signed app candidate and deployed service contract are compatible. It does **not** claim a current member entitlement, cache hit/readback, provider permission for a new acquisition, Watch reachability/ACK, or end-to-end physical acceptance. These are runtime and physical acceptance checks. All read-only gate side effects must remain zero. Build107 readiness identifies provider dispatch as disabled and the request-policy metadata as Build100-bound; this does not block installation of the already signed candidate, but it does block claiming a new acquisition is available. Do not change policy or request course data as part of installation readiness.

## Client-side command and fail-closed behavior

First generate the exact candidate package from the signed archive and review (the helper verifies review signature, feature-manifest binding, codesign, both bundles/builds, and matching native target identity):

```sh
npm run preinstall:development:candidate -- \
  --archive <candidate.xcarchive> \
  --feature-manifest <feature-manifest.json> \
  --review-payload <review-payload.json> \
  --review-signature <review-signature.json> \
  --out <generated-candidate-manifest.json>
```

Session 5 runs its read-only producer against that generated file and returns the JSON receipt. Then run the local gate:

```sh
node tools/preinstall-integration-gate.mjs \
  --archive <candidate.xcarchive> \
  --feature-manifest <manifest.json> \
  --review-payload <payload.json> \
  --review-signature <signature.json> \
  --candidate-manifest <generated-candidate-manifest.json> \
  --readiness <session5-preinstall-readiness.json>
```

The client gate verifies the detached review signature with the pinned Development review key, checks the feature-manifest digest and source/build/Hermes binding, runs `codesign --verify --deep --strict` on both archived targets, and verifies target bundle IDs/build numbers/team before comparing candidate fields with Session 5's live receipt. A protected credential may be read in memory by the local Watch preflight when needed; the receipt must prove no secret value was emitted. Exit 0 and `GO` are required before install. Any missing, stale, unsigned/unverified, mismatched, or not-ready descriptor/cache/Watch contract returns `NO-GO` with sanitized blocker codes. The gate is not a grant and does not call an acquisition, profile-renewal, authorization, or provider endpoint.

## Current application to Build 97

Session 5's 2026-12-03 15:22Z readiness record is **NO-GO**: it identifies a stale Build 88 descriptor, no signed descriptor, zero source pins, no cache-access config, and no Watch V3 config. Provider calls are disabled and no credits were used. No signed Build 97 archive/manifest or matching source review identity was present in that handoff receipt. Build 97 cannot be installed until a new descriptor is generated from the exact signed candidate and all cache/Watch service checks pass. This is a backend readiness result, not a reason to weaken licensing or open routes.

## Coordination boundary

Session 5 owns generating and validating the live protected descriptor and producing this read-only receipt. Session 3 owns verifying candidate binding and enforcing the installation gate. The check should be invoked automatically by the install/release wrapper; no one should manually transcribe hashes or change runtime settings to obtain GO. Per-round recipient authorization, entitlement, and actual route activation remain separate runtime controls.
