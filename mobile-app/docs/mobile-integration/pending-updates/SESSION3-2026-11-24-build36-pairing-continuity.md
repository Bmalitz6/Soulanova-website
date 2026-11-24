# Session 3 — Build 35 → 36 pairing continuity correction

## Finding

The Watch's stable installation scope and Secure Enclave-backed public key are persisted in Keychain. However, `GolfScorecardV2Snapshot.pairingBindingSHA256` also hashes `SoulGolfNativeReceiverIntegrationCommit`:

```text
soulgolf.watch-pair-binding.v1\n<watchInstallationScope>\n<receiverNativeIntegrationCommit>\n<SHA256(publicKeyX963)> 
```

The Watch signs that receiver commit in its fresh installation proof. The iPhone native bridge derives its current pairing digest from that proof. The Development pairing issuer verifies the signed proof, derives the same version-bound digest, and persists both the digest and receiver commit. Its authenticated GET verifies the stored digest against the stored receiver commit and returns the active record.

Therefore Build 35 → 36 does **not** change the enrolled member, phone certificate, Watch scope, or Watch key, and does not itself revoke/delete the server record. But it changes the digest and receiver-version metadata presented by the upgraded app. The old client validator incorrectly required the active server record's version-derived digest and receiver commit to equal the new build's values, so it rejected the otherwise-active existing pairing. The failure is client-side compatibility validation, not an identity/key loss or a server revocation.

## Correction

Changed `mobile-app/soulgolf/watchPairingEnrollmentV1.ts`:

- Authenticated `server_verified_pair_record` readback may now span receiver software upgrades when the stable member, enrolled phone installation, phone certificate, Watch installation scope, and Watch public-key fingerprint all match.
- It continues to require a well-formed stored digest and receiver commit, positive generation/revision, a currently unexpired record, `revoked: false`, and the server-verified source marker. The Development server independently recomputes the persisted digest and only returns active records.
- Newly created enrollment responses remain strict: they must match the current build's exact challenge digest and receiver commit. Challenge signature/freshness, Watch proof, phone attestation, generation, revocation, and server authorization checks were not relaxed.
- No native key, Keychain entry, app identity, enrollment record, server code, database, or archive was changed.

## Regression coverage and validation

- Added test: an authenticated active Build 35 pair survives a Build 36 receiver metadata change for identical stable identities.
- The same test rejects changed member, phone installation, phone certificate, Watch scope/key, expired/revoked/unverified record, malformed digest/commit, and invalid generation/revision. It also confirms a new enrollment response with old-build metadata is rejected and a current-build response is accepted.
- Focused Watch pairing and WatchConnectivity tests: **25/25 PASS**.
- Full current mobile test glob: **924/924 PASS** (includes concurrently present uncommitted Daily Inspiration tests; those files were not staged or modified by this fix).
- TypeScript: PASS. Expo lint: PASS. Swift parse of affected Watch sources: PASS. `git diff --check`: PASS.
- No physical-device active-pair readback was performed; no backend or licensed transfer was called.

## Build and installation status

The prior Build 36 archive `/private/tmp/Soulanova-OwnerField-WatchScorecard-Build36-1d5bc01.xcarchive` does **not** contain this JavaScript compatibility correction and is superseded as an installation candidate. Do not install it. Build 35 remains installed; no device action or pairing reset occurred. A replacement Build 36 archive requires a new owner-authorized archive attempt. Physical acceptance remains to read back the existing active pair after that replacement is separately approved and installed; no licensed scorecard transfer is enabled.

No Production change, provider call, credit use, identity regeneration, pair reset, app-data clearing, or cache change occurred.

## Canonical reconciliation

Append this result to the canonical master only under the existing shared nonblocking `fcntl.flock(LOCK_EX|LOCK_NB)` procedure. While holding the lock, reconcile exact canonical SHA-256 and mtime with the latest receipt-ledger row. Preserve the existing canonical, prior snapshot, ledger, and receipt. If the values differ or the lock is unavailable, leave this report append-only and pending.
