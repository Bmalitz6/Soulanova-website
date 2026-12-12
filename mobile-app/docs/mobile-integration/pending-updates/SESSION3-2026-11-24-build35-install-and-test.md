# Session 3 — Build 35 in-place installation and synthetic test status

Timestamp: 2026-11-24 UTC
Worktree: `/Users/bob/Documents/Soulanova/Soulanova-Session3-Outline-Interruption-Review-2026-11-18`
Branch: `codex/session3-outline-interruption-review-2026-11-18`
Archive: `/private/tmp/Soulanova-OwnerField-WatchV2Synthetic-Build35-535996f.xcarchive`
Implementation fix: `bb96d024e9c4db50d5e6f4bc2f8f156c80af85b7`
Build metadata/source provenance: `535996f2df0021c75658c6e0d6e0bc7844e67028`

## Installation evidence

- Archive identity/signatures were rechecked immediately before installation: iPhone `com.soulanova.wellness`, Watch `com.soulanova.wellness.watchkitapp`, both Build 35, existing Apple Development identity/team and previously verified entitlement parity. Archive matched the approved Build 35 artifact.
- The approved iPhone UDID `00008160-00127D3E3690000A` was identified as the physical iPhone 18 Pro Max. In-place `devicectl device install app` completed successfully; no uninstall, erase, reset or data-clearing command was run.
- Immediately after iPhone install, CoreDevice reported Soulanova `1.0.0 (35)`.
- CoreDevice initially reported Watch companion Build 34. The signed companion embedded in this archive was installed in place to the paired physical Apple Watch Ultra 3 UDID `00008310-0001029E3A60E01E`; the operation completed successfully. CoreDevice then reported `com.soulanova.wellness.watchkitapp`, `1.0.0 (35)` on the Watch.
- Both devices were connected at post-install verification.

## Physical acceptance status

- The iPhone could not be launched by CoreDevice because iOS reported the device locked (`FBSOpenApplicationServiceErrorDomain`, device not unlocked). Therefore existing account/session, pairing record, enrollment, Stony Ford course data and app-data continuity could not be read back after install.
- No Build 35 synthetic scorecard was sent. No Watch display result is claimed. No pairing reset or enrollment action occurred.
- The owner must unlock the iPhone, open Soulanova, verify the existing signed-in account, Stony Ford access and pairing, open SoulGolf on both devices, then tap once: **Development tools → Watch V2 · synthetic test → Send 18-hole synthetic scorecard**. Confirm the Watch shows **Fictional Test Course**, all 18 holes and the fictional/not-live-GPS label. If the paired Watch app does not launch at Build 35, use the iPhone Watch app to open Soulanova. Do not reset pairing or use any licensed transfer control.

## Boundaries

No provider/backend request, licensed data transfer, Production action, pairing reset, account reset, or data clearing occurred. The new Build 35 binary is installed on both devices; existing data continuity is not yet physically verified because the iPhone remained locked. Owner physical confirmation is required before declaring synthetic acceptance.
