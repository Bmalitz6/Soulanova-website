# Session 3 — in-app renderer revision, November 18, 2026

Owner rejected 23282aa. Its files/history remain recoverable; this revision is not owner-approved. Based on f322ceb, preserving accepted 1595afd native integration and cb82b30 runtime source. Work occurs only in Session 3's isolated renderer checkout and its own existing 8086 serving checkout.

## Actual application changes

The existing Fictional DEMO Course Explorer uses the actual React Native map component, with a larger map surface, floating Back/course/bag controls, readable hole/par/demo-scorecard hierarchy, compact 18-hole selection, zoom, bounded pan, Fit and orientation controls. Course/tee selection, bag, measuring tools, Watch acknowledgment and End Round retain their existing callbacks in secondary sheets. Clubhouse and compact Tee Times are unchanged. Delivered real-course views reuse the presentation without inventing facts or enabling fills.

Original procedural seamless grass, sand and water grains are bundled locally; source and SHA-256 provenance are in mobile-app/assets/golfMaterials/PROVENANCE.json. No photographs, provider data, course geometry or third-party assets were generated/copied. Materials decorate only validated areas of the pre-existing fictional demo. Shapes, hole associations and scorecard values remain the existing clearly labeled DEMO fixtures. No new owner-facing testing route, HTML gallery, enrollment ceremony or provider request is introduced. Internal HTML/SVG source checks are not physical iPhone rendering evidence and are not the owner review deliverable.

Live HoleOutlinesV1 remains outline-only: polygonFill=false, no inferred outer/inner roles, no filled HoleBoundary, no geometry-derived distances or front/center/back claims. Current DTO lacks verified par/yardage, so no live values are manufactured. Expiry, account/lifecycle clearing, source/member binding, GPS lease, Watch transport and delivery security are unchanged. This JavaScript delivery does not activate earlier uninstalled native source changes.

## Validation

601/601 JavaScript tests pass, no skips. TypeScript and full-app Expo lint pass. iOS and Android static exports pass (/private/tmp/session3-inapp-v2-export). Internal actual-RN-source checks at 320x568, 390x844 and 430x932: no horizontal overflow, zero sub-44-point controls, selected hole visible. No native code changed in this revision; no rebuild, install, signing or Watch geometry activation. No dependency/lockfile changes. Physical visual quality, pan gestures and sheets require owner review inside the installed app after reload; no physical PASS is claimed.

## Limits and next review

Open SoulGolf → Explore Courses → Fictional DEMO on the existing 8086 client. This is the existing fictional course, not Otterkill or Stony Ford. Evaluate presentation and navigation, not real geography/GPS. Actual real-course source polygons require reviewed area semantics before fills. High-detail aerials additionally require licensed imagery; no provider calls/purchases are authorized or performed. Benchmark pages informed hierarchy only: https://golfshot.com/play-with-confidence and https://help.18birdies.com/article/37-using-gps-on-the-golf-course . No proprietary design/assets copied.

8081/8084/8085 remain stopped; existing 8086 PID179 retained. Existing native installed baseline1595afd and rollback refs preserved. No Production, STRACKA credits, new grants, API calls, additional Metro, other-session file edits, TestFlight or deployment.
