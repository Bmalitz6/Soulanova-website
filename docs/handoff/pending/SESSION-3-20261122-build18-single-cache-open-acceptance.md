# Session 3 — Build 18 single Stony Ford cache-open acceptance

**Recorded:** 2026-11-22 UTC
**Worktree:** `/Users/bob/Documents/Soulanova/Soulanova-Session3-Outline-Interruption-Review-2026-11-18`
**Branch:** `codex/session3-outline-interruption-review-2026-11-18`
**HEAD before this documentation update:** `258514a7f09fa2419a7b9a54d8cc50e1c32a40ca`

## Development deployment and installed app confirmation

Per owner-provided Session 4 result: Development project `rhkaerduobytsmezllpe`, `soulgolf-course-cache-access` version 3 deployed 2026-11-21 23:41:50 UTC, with source fix `d71a0bf` removing the invalid `installation_scope` entitlement filter. This deployment was not changed in this session.

Read-only device inventory reconfirmed the connected iPhone 18 Pro Max has `com.soulanova.wellness` version 1.0.0, Build 18. The signed archive remains Development-bound to project `rhkaerduobytsmezllpe`, owner-field signer environment, configured Development public pin, and owner UUID. The owner-field diagnostic native bridge/panel were previously verified in the signed archive. App was launched successfully after installation.

## One-attempt status

No Stony Ford authorization/open request has been made yet. The current signed-in account and native enrollment cannot be verified from the Mac inventory. `devicectl` does not provide screen-tap support, and iPhone Mirroring opened only its welcome state; no authenticated remote-control session was established. We therefore stopped before triggering the endpoint. This respects the one-attempt limit and avoids making a direct Mac request that would not use the app's Secure Enclave/device-bound flow.

Required one-time physical action: while the app is signed in to the authorized Development member account and the phone is online, owner taps **SoulGolf → Development Tools → Check Stony Ford authorization** exactly once. The resulting diagnostic will show the challenge/authorize HTTP statuses, sanitized stage results, first failure stage, and aggregate hole/tee/par/distance counts. Return those values only. Do not retry. Until that single in-app action occurs, there is no HTTP status, no `context-read` result, and no claim that course fields display on iPhone.

No API call, STRACKA request, retry, app rebuild, cache/key/account data change, backend deployment, or Production operation occurred in this test.

## Canonical reconciliation

Canonical path: `/Users/bob/Documents/Soulanova/Soulanova-website/docs/SOULANOVA_MASTER_HANDOFF.md`. The latest preflight under the shared lock found the canonical SHA-256 still differs from the most recent Session 3 receipt/ledger. This update remains append-only pending and must be reconciled with the other pending Session 3 records under the established shared lock; no stale canonical content was overwritten.
