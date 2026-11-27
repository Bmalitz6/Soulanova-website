# Session 3 — Build 59 live round readiness verification

Date: 2026-11-27

## Physical-device checks

- CoreDevice sees the physical iPhone 18 Pro Max and Apple Watch Ultra 3 connected. Read-only app inventory reports `com.soulanova.wellness` Build 59 and `com.soulanova.wellness.watchkitapp` Build 59; both application containers remain accessible.
- A fresh iPhone screenshot attempt returned a black frame. No current scorecard or Development diagnostic values were visible. No container was copied/opened, no journal event data or credentials were accessed, and no app state was changed.
- Owner-reported selection is the existing Stony Ford White round and the iPhone reported “Your round is synced to your Soulanova account.” This does not expose its exact server revision or encrypted pending-event count.
- Development `soulgolf-round-sync` v11/JWT state was verified in the prior Session 3 read-only check. No new request was made in this readiness inspection.

## Build 59 diagnostic capability

- The source contains `isPhoneRoundServerReady(round)`, which requires an active, nondeleted/noncompleted round, `sync === 'saved'`, a safe nonnegative `serverRevision`, and no `pendingEvents`.
- The signed Build 59 native bridge contains member-scoped read-only `readPhoneFieldRounds` and `readPhoneRoundEvents`. The JS scorecard calls them while it is open to recover and reconcile its encrypted records. They do not have a CoreDevice command-line interface and are not wired to a Development Tools screen that reports sanitized readiness.
- The iPhone round UI exposes a generic account-synced status; it does not display revision validity or pending-event count. Build 59 therefore cannot expose the requested exact facts through the available safe external diagnostics used here.

## Sanitized result

| Field | Result |
|---|---|
| Course / tee | Owner-reported Stony Ford White; not visible in this black screen capture |
| Active and incomplete | Not independently observable in this inspection |
| Account-server revision valid | Unknown; exact revision not exposed |
| Encrypted pending score-event count | Unknown; journal not read through app bridge in this session |
| V3 readiness | **NOT READY for authorization (not verified)** |

No revision or queue count is inferred from the generic “synced” message. Both V3 routes remain disabled. No V3 challenge/authorization, STRACKA call, provider-credit use, installation, backend change, Production change, account reset, or data mutation occurred.

## Smallest safe diagnostic path

In a future owner-approved Development build, add one owner-only, read-only “Round readiness” action in the existing Development Tools. While the authenticated member’s round is open, it should call the existing native journal readers for the exact current round, merge/validate locally, and apply the existing `isPhoneRoundServerReady` predicate. It may use the existing authenticated round-history/readback method to verify the server revision for the same round and selection. Show only course/tee, active/incomplete, revision-valid, pending-event count, and READY/NOT READY; never show member IDs, tokens, event contents, or round payloads. This requires a new app build; no such diagnostic was added or installed in this task.

Keep Session 5’s V3 routes disabled until this diagnostic returns READY and the owner authorizes the one physical attempt. Then close both routes immediately after that attempt, even on failure.
