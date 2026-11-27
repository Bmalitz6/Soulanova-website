# Session 3 — Build 59, SoulFuel photo readiness, and TestFlight preparation

Date: 2026-11-26

## SoulGolf Build 59 candidate

- Registration correction: `136f575d61748a36bfb2d04404a0eebf364e8376`.
- Build metadata/source snapshot: `01848609ca8d311f723f8f882e156fbdf259706d`.
- Archive: `/private/tmp/Soulanova-OwnerField-SoulGolf-RoundRegistration-Build59-0184860-final.xcarchive`.
- Manifest: `/private/tmp/Soulanova-OwnerField-SoulGolf-RoundRegistration-Build59-0184860-final-feature-manifest.json`.
- Manifest SHA-256: `c54f0d4f5390c89509bc76de4105f094d73d3dadb157c462fe715f3b7f10d1a9`.
- iPhone: `com.soulanova.wellness`, version 1.0.0, build 59. Watch companion: `com.soulanova.wellness.watchkitapp`, version 1.0.0, build 59.
- Both signed app bundles pass `codesign --verify --deep --strict`; team `3TYC2X852W`; Development entitlements match the Build 58 baseline. Embedded standalone Hermes bundle is SHA-256 `3cc5ca598a21caa0be858aac5369da6b25b548093badd415b079af63a880156f`; Expo Updates is disabled. Development Supabase configuration is included and archive postflight passed without printing values.
- `soulgolf-round-sync` v11 remains ACTIVE with JWT verification. The saved-round Resume Phone Scorecard action reads the encrypted journal and invokes the existing registration path once when a server revision is absent; viewing history alone does not register. Queued event IDs/sequences are retained. The strict Watch gate still requires an active member round, confirmed server revision, and zero pending score events. Physical registration/readback remains unverified.
- Direct-cache Watch V3 is enabled only in the owner-field Development client; gateway routes were not activated or called. Licensed Watch V2 remains disabled. No device install, provider call, credit use, deployment, Production change, or data mutation occurred.
- Validation: full mobile suite 1069/1069; focused build-env/phone-round-storage/round-sync 41/41; TypeScript, Expo lint, build-env preflight, `git diff --check`, Xcode Release archive, and phone/Watch signature, bundle-ID, entitlement and configuration verification passed. The full suite included pre-existing dirty Daily Inspiration tests/source, but those unrelated changes were excluded from the clean Build 59 source snapshot and archive. Xcode emitted nonfatal always-run script phase warnings.
- **Install status:** not installed. Build 58 remains the reported installed version on both devices. Separate owner approval is required for Build 59 installation.

## SoulFuel meal-photo Development readiness

- Mobile request/response implementation matches the reviewed contract: authenticated Supabase invocation; `requestId`, MIME type, base64 image, and `processingConsent:true`; `estimated`/`uncertain` states; USDA provenance; nullable nutrients; editable food/portion review; manual fallback; explicit confirmation before diary save. The screen states “Up to 3 scans per UTC day” and discloses default OpenAI abuse-monitoring retention up to 30 days.
- Build 59 deliberately embeds the Development recognition gate as **disabled**; Production remains fail-closed. This preserves the no-call boundary.
- Development function `soulfuel-meal-recognition` is reported/CLI-listed ACTIVE v3 with JWT verification. This alone does not prove deployed source equivalence or write-only runtime values. The effective model, per-call and daily budget, `SOULFUEL_MEAL_SCAN_ENABLED`, max-daily configuration, and server-side source receipt/hash have not been independently verified. Owner-reported OpenAI $5 monthly enforcement was not independently verified. No image, OpenAI, or USDA request was made.
- **GO/NO-GO:** NO-GO for a real photo test or enabling the client gate until Session 4 verifies deployed source/receipt and protected Development configuration (model, cost reservation/budget, max daily scans and server feature flag) without exposing values, and the owner approves the explicit Development test. Keep the feature gate disabled meanwhile. Build 59 is not an AI-enabled candidate.

## TestFlight preparation

- Current candidate is a Development archive with `get-task-allow=true`; it is not an App Store distribution archive and was not uploaded.
- Before a TestFlight candidate: use the existing `mobileapp` Release/store-distribution configuration and App Store Connect record; verify Apple distribution signing/profiles for iPhone and embedded Watch, matching bundle IDs/build numbers, HealthKit entitlements, final export validation, and release-only feature gates (Development tools, owner controls, licensed Watch transfer, and AI recognition disabled unless separately approved and validated).
- Complete App Store Connect metadata, age rating, export-compliance answers, privacy nutrition labels, privacy policy/support URLs, data collection/retention disclosures for HealthKit, photos, nutrition, account identifiers and analytics, and account/deletion support flow. Verify purpose strings, privacy manifests and third-party SDK declarations against the final archive.
- Prepare dedicated non-owner tester accounts with documented entitlements and synthetic/test data; do not distribute owner credentials or the owner-field Development bundle. Conduct two-member isolation, sign-out/account-switch, local/offline round and diary, deletion-tombstone, and physical iPhone/Watch regression before external testing. External TestFlight distribution requires Apple Beta App Review; no upload or invitations occurred.
- TestFlight readiness: **NO-GO** until distribution signing/App Store Connect metadata, privacy disclosures/release checks, dedicated tester accounts, and physical acceptance are verified.

## Owner actions on return

1. Review and separately approve Build 59 installation; it is not installed automatically.
2. After installation, open the existing Stony Ford round and use Resume Phone Scorecard once; inspect authenticated server revision and pending-event receipts. Do not activate V3 unless strict readiness passes.
3. Coordinate one V3 attempt with Session 5 only after routes are explicitly approved and the account round is ready; keep licensed provider calls off.
4. For meal photo testing, wait for Session 4’s sanitized runtime-config/source verification and separate Development test approval. Do not enable the server flag or submit an image before then.
5. Complete the TestFlight release gates above before any upload.

## Owner-approved Build 59 installation — 2026-11-26

- Reverified the approved manifest SHA-256, embedded iPhone/Watch signatures, bundle identifiers and build 59 metadata before installing. The target physical iPhone 18 Pro Max and paired physical Apple Watch Ultra 3 were connected. Both had Build 58 before the update.
- Installed the iPhone app in place with `devicectl device install app`, then installed the signed embedded Watch app in place on the connected paired Watch. No uninstall, reset, data-clearing, enrollment change, pairing change or backend action was used.
- Post-install `devicectl device info apps` reports iPhone `com.soulanova.wellness` 1.0.0 (59), container accessible; Watch `com.soulanova.wellness.watchkitapp` 1.0.0 (59), container accessible. No container contents were read or changed.
- `devicectl device process launch` returned success for both bundle IDs. The iPhone post-launch screenshot showed Soulanova Home. The Watch screenshot showed its clock face, so a visible foreground SoulGolf screen is **not confirmed**; owner should open SoulGolf from the Watch app grid.
- No visual confirmation of the saved Stony Ford round, account revision, event receipt count, or zero-pending-event gate was available. The owner was asked to use **SoulGolf → Rounds → existing Stony Ford round → Resume Phone Scorecard once** and report the status. No registration is inferred from launch/history, and no V3 challenge/authorization was invoked. V3 routes remain unactivated pending confirmed round readiness and coordinated Session 5 action.
- Physical acceptance remains open: confirm existing round/account contents after install; verify resume produces the authenticated revision and zero queued events; then—only if ready—coordinate one approved V3 attempt and immediate route closure with Session 5. Confirm actual Stony Ford information on the foreground Watch; installation is not course-delivery acceptance.

## Owner-reported round-sync success and V3 gate — 2026-11-27

- Owner reports resuming the existing Stony Ford round on Build 59 and seeing **“Your round is synced to your Soulanova account.”** Read-only Supabase CLI listing independently confirms Development `soulgolf-round-sync` v11 ACTIVE with `verify_jwt=true`.
- Current iPhone screen capture shows the existing Stony Ford White round, 0/18 holes entered, labeled saved to the Soulanova account. It also shows one previously deleted round hidden locally with account removal pending; the encrypted record/tombstone was not modified.
- Build 59 source gates V3 readiness with `isPhoneRoundServerReady`: active, not deleted/completed, `sync==='saved'`, a safe nonnegative server revision, and no pending score events. The owner’s sync confirmation is consistent with the registration/acknowledgement path. However, a numeric revision and queue count were not exposed in the screen or directly read back during this session; record these as not independently observed, not fabricated.
- Session 5 read-only check confirms both `POST /device/profile-renewal-v3` and `POST /session5/scorecard-watch-direct-v3` remain locked with HTTP 423. Its runbook requires both protected descriptors enabled for a single attempt and immediate disable/restart/423 verification afterward. Session 5 did not activate either route. The gateway SSH host identity is not verified, so changing its protected route descriptors is blocked pending trusted host-key verification. No authenticated challenge, V3 authorization, course transfer, STRACKA call or provider-credit use occurred.
- Watch is connected to CoreDevice and Build 59 remains installed, but the post-launch screen capture showed the clock face, not SoulGolf. The owner must foreground SoulGolf on the Watch before any single attempt.
- **Result:** round sync acknowledged in-app; exact server revision/queue values not directly surfaced; no Watch authorization attempt; real Stony Ford Watch delivery remains unverified. Resume only after Session 5 verifies the gateway SSH host identity and the owner foregrounds SoulGolf. Then confirm readiness and perform at most the previously approved one attempt, closing both routes immediately even on failure.
- Session 5’s precise host-key gate: its workspace has no independently verified fingerprint; the existing `ssh-keyscan` fingerprint is explicitly an untrusted candidate and must not be pinned as trusted. In the authenticated DigitalOcean Console for Development Droplet `619343811` (`174.138.67.186`, NYC3), run `sudo ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` and compare that output with the candidate in Session 5’s pending trust note `docs/handoff/pending/SESSION-5-20261126T023454Z-build57-hosting-trust-followup.md`. Share only the confirmed public fingerprint. If it matches, Session 5 may pin it with strict host checking and perform the already-approved one-shot route workflow; if not, stop. No credential or private key is needed.
