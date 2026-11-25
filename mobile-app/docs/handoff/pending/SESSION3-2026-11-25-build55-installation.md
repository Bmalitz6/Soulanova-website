# Session 3 — Build 55 in-place installation result

Date: 2026-11-25

## Approved artifact verification

- Archive: `/private/tmp/Soulanova-OwnerField-SoulGolf-DirectCacheV3-Build55-583abaf.xcarchive`
- Manifest: `/private/tmp/Soulanova-OwnerField-SoulGolf-DirectCacheV3-Build55-583abaf-feature-manifest.json`
- Expected and observed manifest SHA-256: `ff1563d56b46b2954650e0260d69632600e9c40e9fe6ea5c78ffdc8d6d16401d`
- Source: `583abafd7b2148f52eb35f541a1689c473c7f839`; native V3 implementation `df1f7c893e47c5b2f6b625d701f0fcddcc74d186`.
- Rechecked archive metadata and strict signatures for iPhone `com.soulanova.wellness` and embedded Watch `com.soulanova.wellness.watchkitapp`; both are version 1.0.0/build 55, Development team `3TYC2X852W`. V3 is enabled in the designated owner Development candidate; licensed V2, derived Watch transfer, Production V3, persistent Watch course data and backend course-row transfer remain disabled.

## Physical installation and launch

- iPhone 18 Pro Max UDID `00008160-00127D3E3690000A`: before install, Build 52; CoreDevice reported available and paired. The single approved in-place install completed successfully. Read-only postflight reports Build 55 and `containerAccessible: true`.
- Apple Watch Ultra 3 UDID `00008310-0001029E3A60E01E`: before install, Build 48; CoreDevice reported connected and paired. The single approved in-place install of the embedded Watch app completed successfully. Read-only postflight reports Build 55 and `containerAccessible: true`.
- Watch app launch by `com.soulanova.wellness.watchkitapp` succeeded (CoreDevice process 2994 at launch). This confirms process launch, not visual Stony Ford display.
- iPhone launch was attempted once and denied: `CoreDeviceError 10002`, underlying `FBSOpenApplicationErrorDomain 7`, reason `Locked` / device was not unlocked. No retry was made. Owner must unlock the iPhone and open Soulanova once to verify its UI launch.
- Container accessibility is confirmed for both installed apps. No uninstall, reset, pairing reset or data clearing occurred. App-data contents and authenticated account state were not opened or inspected; preservation is supported by in-place installation and accessible containers, but content-level continuity remains unverified pending owner unlock.
- No V3 listener started, challenge/authorize request sent, STRACKA request made, provider credit used, backend changed or Production action taken. No physical course delivery is claimed.

## Next action

Owner unlocks the iPhone and opens Soulanova. Then perform a read-only build/UI check. V3 transfer remains gated on separately authorized listener activation and successful on-device validation of the original signed permission, acquisition and V2 access envelopes against the configured pin. Do not retry installation.
