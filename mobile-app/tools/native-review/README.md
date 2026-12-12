# Development native-review signing

The v1 contract is defined by Session 5 in `SESSION5_DETACHED_SOURCE_REVIEW_V1_CONTRACT.md`.
It authenticates a source/archive review only. It is not a course permission,
provider-spend approval, route activation, Watch grant, deployment approval, or
Production authorization.

## Dedicated identity and trust

- Key ID: `soulanova-development-native-review-v1`.
- Certificate: `trust/dev-review-signer.pem`, a Development-only P-256 non-CA
  certificate. Its DER SHA-256 pin is compiled into Session 5's verifier.
- The encrypted private key lives outside the repository under the current
  owner's `~/Library/Application Support/Soulanova/DevelopmentReviewSigning/`.
  Its passphrase is stored as a `WhenUnlockedThisDeviceOnly` Keychain item.
- `read-keychain-secret.swift` requests the passphrase without UI interaction;
  the signer never prints or writes it. No enrollment/course CA or Apple app
  signing key is used.
- Rotation requires a reviewed pin update in Session 5 and a new signer
  certificate. Unknown pins fail closed.

## Build 84

The review payload is produced by Session 5 after the archive and source checks.
To sign the exact canonical payload after verifying its archive bindings:

```sh
npm run native-review:sign -- \
  /private/tmp/Soulanova-OwnerField-SoulGolf-SoulFuel-Build84-review-payload-v1.canonical.json \
  /private/tmp/Soulanova-OwnerField-SoulGolf-SoulFuel-Build84-459013d.xcarchive \
  /private/tmp/Soulanova-OwnerField-SoulGolf-SoulFuel-Build84-459013d-feature-manifest.json \
  /private/tmp/Soulanova-OwnerField-SoulGolf-SoulFuel-Build84-review-signature-v1.json
```

The signer rechecks the pinned source commit/tree and every reviewed file hash,
the feature manifest, both archived app identities/builds, Hermes digest, and
deep/strict app signatures. It then signs only canonical payload bytes with the
v1 domain separator. Session 5's `verifyDevelopmentNativeReview` verifies the
detached envelope against its fixed public-key pin.

## Release-pipeline policy

The review is required for an acquisition-permission candidate because that
permission must be bound to the exact reviewed source and archive. It is not a
manual approval gate for every Development or Production build. The release
pipeline can run the Session 5 static review payload producer, this post-archive
signer, and the Session 5 verifier as one deterministic Development-release
stage. Builds that do not request a licensed acquisition permission can omit
that stage. The signature itself never authorizes live acquisition or Watch
delivery; those remain independent server-side grants.
