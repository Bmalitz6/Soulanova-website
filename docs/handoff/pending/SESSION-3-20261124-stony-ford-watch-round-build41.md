# Session 3 — Stony Ford Watch round handoff / Build 41 candidate

Date: 2026-11-24

## Result

A clean Development iPhone + Apple Watch Build 41 archive was created from source commit `221da7e97ed4bcf5276d80f03d8b16260f5a84f6`. It contains the prior phone round encrypted readback correction, the explicit phone-to-Watch missing-packet status, and Build 40's Watch scoring/navigation implementation. It is **not installed**. The archive does not activate or contain a real Stony Ford 18-hole Watch transfer.

Archive: `/private/tmp/Soulanova-OwnerField-SoulGolf-Build41-221da7e.xcarchive`
Manifest: `/private/tmp/Soulanova-OwnerField-SoulGolf-Build41-artifact-manifest.json`
Manifest SHA-256: `131d64c992524ae0b66e416720c51d3c2df852e0b4374cf35a65da4234b71e48`

## Build provenance and verification

- Source was materialized with `git archive` at the exact commit above; uncommitted Daily Inspiration work was excluded.
- Source ancestors include Watch scorecard retention `7641344f00479d25d57f303e1154be7276df4373`, Stony Ford foreground restoration `fa7d19c5eedd59f2d377f651c19e4f54fab30b82`, and pairing continuity `1bd4db6`.
- Development preflight passed for project `rhkaerduobytsmezllpe`; secret values were withheld.
- Focused owner-build, round persistence, Watch navigation/scoring, synthetic receiver, V2 validation, delivered-course and WatchConnectivity tests: **60/60 passed**.
- Full mobile test suite: **967/967 passed**. TypeScript, Expo lint, and `git diff --check` passed.
- Signed Release archive succeeded with the embedded Watch target. Both bundles are version `1.0.0`, Build `41`: iPhone `com.soulanova.wellness`; Watch `com.soulanova.wellness.watchkitapp`.
- iPhone and Watch `codesign --verify --deep --strict` passed. Team `3TYC2X852W`, Apple Development signing identity, bundle IDs, and entitlements match the verified Build 40 archive. Watch receiver source commit in archived Info.plist exactly matches `221da7e97ed4bcf5276d80f03d8b16260f5a84f6`.
- The archive postflight confirmed the Development Supabase URL and publishable key were embedded (values withheld). Licensed V2 and derived Watch gates are `NO` in both app Info.plists; the owner-field environment forcibly overrides stale V2 enable flags to `false`.
- iPhone executable SHA-256: `ee02e979e939e5b145d28c58b2b2d4cc2512a5f470d8b79230a6dd0ff80a3430`; main JS bundle SHA-256: `830e4de34434d7d3145917494898f522ccf4301b7d858c4029fce9094c271629`; Watch executable SHA-256: `c1ff21f185570ef530c724ef127b70ae0c44378342a4a1605ecb503f6382ea8b`.
- Nonfatal Xcode script-output and upstream Swift actor-isolation warnings remain. No signing or entitlement mismatch was found.

## Stony Ford phone-to-Watch path

`PhoneFieldScoring` persists the active phone round and publishes its member/round/course/tee/hole identity. The host does not equate a displayed encrypted course-cache record with a signed Watch delivery receipt. Automatic course delivery proceeds only if a current signed `DeliveredGroup` receipt matches the member round, course, and tee. Stony Ford's legacy derived sender explicitly rejects provider ID `2XS4FGGP`; there is no V1 fallback. The licensed V2 sender is not wired to round creation and remains default-off. The phone now says that the round is saved but no signed Stony Ford Watch packet was sent/queued. The Watch separately distinguishes no packet received from the disabled V2 build gate.

Build 41 preserves the Build 40 Watch UI: 18-hole page navigation, strokes/putts/penalties controls, Save & Next, running totals, encrypted member-scoped local score journal and the existing offline phone event path. Watch saving and physical synchronization remain unverified on this archive; no new physical test was performed. The phone encrypted readback fix verifies canonical structural equality before Save & Next advances and does not require par/GIR/provider data/Watch pairing. Source-level regressions cover manual 5-stroke/2-putt save, readback failure and reopened round state. Physical persistence still requires installation and owner testing.

## Exact real-course packet and permission blockers

The current Session 5 signed `soulgolf.scorecard-watch.v2` permission is a single selected-hole fact packet. Its allowlist includes course, tee and one hole's identity, par and scorecard distance; it has no `holes[18]` schema or graphics. The signed receiver validates that exact shape. The Session 5 route contract requires a monotonic Watch sequence, but Session 4's trusted context currently provides pair generation/revision and round revision without a separately trusted sequence source; Session 5's resolver fails closed on that missing authority. Do not alias a round or pair revision as the sequence. Until both issuer and receiver/schema are aligned, no valid 18-hole signed packet can be produced or accepted.

The existing Golf Intelligence terms identify in-app scorecards/maps as Normal Use, retain attribution, and allow a one-year cache. The reviewed terms do not name Apple Watch and do not expressly prohibit same-app paired-Watch display; this is not evidence of a categorical ban or affirmative wearable-specific approval. No separate Watch restriction is asserted. Session 5's existing plan still calls for clarification of wearable delivery coverage. Keep real transfer disabled pending the agreed permission and signed issuer contract; do not infer permission or bypass the gate.

Hole illustrations are not in the signed V2 allowlist. The existing policy is volatile Watch facts only; `transferFile` would create a durable file and is not an approved path for licensed data. Sending all high-resolution image data in `sendMessage` is not supported by the current protocol/payload constraints. Graphics therefore remain on iPhone until provider rights and a compatible short-lived asset delivery model are confirmed. Live GPS distances are not part of the approved packet and are not claimed.

## Cross-session integration actions

- **Session 5 issuer:** Extend the signed permission/issuer contract from one `hole` to an ordered, bounded 18-hole scorecard snapshot (or an explicitly supported per-hole online refresh contract), preserve source hashes/expiry, recipient bindings, attribution requirements, replay protection, `watchPersistence:false` and `serverPersistence:false`. Confirm wearable permission scope from existing provider terms/correspondence; do not create a separate licensing project absent a demonstrated requirement. Define a permitted illustration delivery rule or confirm imagery is excluded.
- **Session 4 backend:** Provide an authoritative monotonic Watch message sequence in trusted challenge context, distinct from `pairGeneration`, `pairRevision`, and `roundRevision`, and issue one atomic round/source-bound authorization suitable for the selected member, paired Watch, course, tee, and active round.
- **Session 3 mobile:** After those committed contracts exist, adapt iPhone packet construction, native verification, Watch receiver and paging UI in one versioned schema change. Keep V1/synthetic routes distinct and default-off until validated activation. Then test Watch round activation, 18 holes, offline local scoring, event replay/reconciliation, and iPhone acknowledgements.

## Safety / physical status

No device was installed or modified; Build 41 is a candidate only. Existing pairing, app data and course cache were untouched. No provider request, credit use, deployment, Production change, or licensed Watch transfer occurred. Build 40 remains the prior archive; canonical handoff records say it was not installed. The latest prior owner evidence (Nov 24, 11:58 AM) showed real Stony Ford Hole 1 on iPhone and no active round on Watch. There is no post-Build-41 physical acceptance.

## Cross-session read-only coordination follow-up

- **Session 5:** The authenticated Development `GET /functions/v1/soulgolf-watch-pairing` is the server-authoritative registered-pair readback if the owner-reported activation is current. Pair-only enrollment uses the existing challenge → phone Secure Enclave attestation/enroll flow; the licensed scorecard issuer remains separate and disabled. A pair record does not prove live WatchConnectivity reachability or authorize scorecard facts. Session 5 has not wired this GET into a future scorecard-issuer recheck. No hosted endpoint was called in this work.
- **Session 4:** The existing authority/context cannot provide a suitable Watch sequence. `round_revision` is a different value; `soulgolf_round_events.sequence` is client supplied; `soulgolf_cache_access_proof_sequence` is for cache decisions and is not bound atomically to a round/pair/source. Session 4's `soulgolf-watch-authority` describes round selection as `member_asserted_persisted_unverified`.
- **Minimum safe backend contract:** add a distinct server-authoritative delivery sequence and atomic action that rechecks authenticated entitlement, active round and exact persisted course/tee selection, phone enrollment, source/cache expiry and active unrevoked Watch generation, then binds a fresh sequence/challenge to member, phone/Watch pairing generation, round, course/tee, source hashes/expiry and packet digest. Store only hashes/bindings/challenge metadata, never scorecard facts. To make course/tee source binding authoritative, verify a canonical phone Secure Enclave-signed selection proof against the enrolled public key and existing cache binding, or explicitly state that selector trust remains phone-attested. Do not alias existing counters.
- **Outcome:** Both sessions confirmed these gaps read-only; no source/backend change, deployment, or provider call occurred. The existing paired-Watch record remains a prerequisite only, not a substitute for the missing scorecard issuer authority.
