# Session 3 — Release 1 SoulGolf interface readiness

Read canonical handoff and verified installed receipt before this milestone. Approved UI remains implementation06bf62d / hostdf28c46 / owner approval9d82e6b. No UI, Metro, native, provider, deployment, authentication or membership change is part of this work.

## Current integration status

GO for local fixture/contract integration; NO-GO for Release 1 real mapped golf, live yardages or verified real-course Watch display. Session 5 still has no committed implementation/contract beyond inheriteda4a9a44 at this inspection. Uncommitted Session5 tools, licensed payloads and ZIP were not opened/imported. No API request made.

Added `mobile-app/soulgolf/releaseIntegrationReadiness.ts`, a network/storage-free inspection helper for already authenticated, validated member RAM DTOs. It distinguishes current fixtures, provider-contract outline candidates, scorecard-only data, unknown enums and expired/out-of-bound receipts. Outline availability never sets liveDistancesReady, watchGeometryReady, watchAcknowledged or releaseReady. No runtime route/UI wiring changed; helper is a preparation/export interface, not a replacement validator or release gate bypass.

## Contract Session 5 must supply, through a reviewed commit

1. A pinned implementation/contract commit, sanitized schema fixture and validation tests; provider permission/license/retention evidence and separate owner-accepted real-data outcomes. No licensed payload, credential, token, provider ZIP or full coordinate diagnostic should be committed to the handoff.
2. Exact current parser input: root `publicId`, `name`, `holes[{holeId,holeNumber}]`, `courses[{courseId,name,tees[{teeId,teeName,holes[{holeId,holeNumber,isHoleActive,par,yardage}]}]}]`, optional/null `gpsItems[{holeId,gpsType,shapes:[[ {latitude,longitude} ]]}]`. Hole IDs must map independently to the correct course/tee/number. IDs and units must retain their source meaning. A GPS-only endpoint response needs an explicit, independently validated association with the course/tee scorecard; it cannot be guessed into this shape.
3. Current parser recognizes exact string enums `HoleBoundry`, `TeeboxTrace`, `TeeBoxTrace`, `FairwayTrace`, `GreenTrace`, `BunkerTrace`, `WaterTrace`. Numeric/other enums are counted unsupported, never guessed. Supply authoritative enum/schema semantics before adapting them. Coordinates are numeric decimal WGS84 latitude/longitude within the supported Mercator region. Session5 must establish actual CRS/order, course/hole bounds, path/ring semantics and membership; existing global coordinate bounds alone do not establish surveyed accuracy.
4. `validateDeliveredCourse` yields `DeliveredGroup` with source class, publicId/name, course/tee/hole selections, par/published source-yardage, bounded outlines and coverage counts, attribution and unextended expiry. Supply through the existing authenticated HTTPS/device-key no-store connection, not a new public endpoint or cached bundled dataset. `createDeliveredCourseState` enforces member identity, expiry/maximum600000ms receipt horizon and background clearing. No retention extension/migration/cache needed or authorized here.
5. Watch currently accepts scalar `PermittedWatchMetadata`: sourceClass, expiresAt, courseName, hole, par, referenceYardage, attribution. It sends source units, never inferred yards. Coordinates/polygons are not supported by the current Watch contract. Actual activation/reachability and matching acknowledgment are separate gates. Mini-hole geometry requires a separately reviewed transport/renderer contract before implementation.

## Existing consumers

- Selection / immediate rendering: `SoulGolfHostScreen.presentDelivered` → member-scoped delivered state → `DeliveredCourseExplorer` → `DeliveredCourseView`. First renderable hole is selected without waiting for Watch acknowledgment; courses/tees/holes retain typed IDs. Missing GPS remains scorecard-only, with no decorative substitution.
- Outline preview: fit/project with existing Mercator math, separate polylines and bounded points. No missing vertices, closures, fairways or hazards are inferred; not aerial imagery. Supplied paths are preview-renderable, not automatically verified surveyed polygons. Existing geometry diagnostics distinguish recognized/unsupported records and renderer limits.
- GPS/distance components: shared lease, permission guards, target reliability and range math exist. Delivered outlines/published scorecard yardage are NOT verified front/center/back targets. There is no established source-accuracy/unit/target mapping from Session5 into the member live-distance view yet. Do not derive center/front/back from tee/approach/green reference points or label OSM estimates as live verified distances.
- Watch: scalar transport and matching ACK diagnostics exist; no geometry payload, no verified real distance/Watch acceptance from this milestone. Existing active-round retention and SoulWalk/SoulSafe ownership untouched.
- Premium Home, six tiles, summary, bottom navigation, compact Tee Times/verified links/classifications and developer-only testing route unchanged. Provider testing must never replace Home or become a bottom-tab destination.

## Validation scope / next action

Generated schema fixtures only: preview-capable paths, null/empty GPS, scorecard-only metadata, unknown enums, missing/expired/overlong lifetime. Existing immediate receive→Explore rendering, synthetic Watch reply/deadline, member lifecycle and approved premium navigation tests included. No new physical-device, live-provider, licensing or production-security PASS claimed.

Next authorized action: Session5 commits/reviews the sanitized interface and data-validation package; Session3 may compare/adapt it in this isolated candidate using fixtures, preserving source classification, member scope and expiry. Real provider lookup/device or Release1 acceptance remains Session5/owner scoped; this milestone grants no call, spend, deployment, install or service restart.

Validation result:23/23 focused tests PASS (0 failed/skipped); whole-app TypeScript PASS; lint on the new helper/test PASS. Approved Home/Host/Clubhouse/Dashboard/bottom-nav runtime diff against06bf62d is empty. Historical527-test full-suite result is retained, not rerun/recounted as this milestone. No Metro delivery was performed because the new helper is an unmounted local preparation interface.
