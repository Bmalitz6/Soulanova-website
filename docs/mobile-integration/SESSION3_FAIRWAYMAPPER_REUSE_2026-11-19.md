# Session 3 — original FairwayMapper reuse, 2026-11-19

## Verified source and current use

Original owner file: `/Users/bob/Documents/Soulanova/SoulGolf-Build1/docs/Otterkill Country Club-map.geojson` (426,617 bytes), SHA-256 `ef597bffe34a15f2b4c5d1d5cd2677dde4105433177176bf47e35ad5b53ba2b3`. Source URL: https://www.fairwaymapper.com/map/otterkill-country-club-us . Source folder is not itself a Git repository; do not invent a source commit.

Original implementations: `SoulGolf-Build1/evaluation/fairwaymapper/{geojson,render,run}.mjs`; existing 18 projected maps in `evaluation/otterkill-build6/maps/hole-{1..18}.{json,webp}`. Provenance: `integration/premium/src/data/otterkill/PROVENANCE.md`. The native app already bundles those maps under `mobile-app/soulgolf/canonical/src/data/otterkill/`; legacy `OtterkillExplorer` uses them. Before this correction the normal `MemberCoursesScreen → CourseExperience` bypassed them. There is no installed FairwayMapper SDK or live mapping service integration.

Source inspection found183 features,18 explicit uniquely numbered playing paths,165 unassigned/context features. Inversion of all18 existing projected paths against the original GeoJSON agrees within3.56e-14 degrees; projection is reused, not reconstructed. Existing decorative images, source files and shape renderer remain unchanged. No Stony Ford FairwayMapper export was located.

## Implemented restoration

`ownerExportLayout.ts` reuses the existing inverse transform and18 path assets. Exact corroborated course/locality and existing owner Development checks are required. Course Hole List uses each numbered path to frame its own native Google satellite thumbnail; selecting a row opens the corresponding path-framed satellite view, with local Previous/Next1–18 and optional overview. Google SDK renders imagery directly; no static-image service, downloaded tiles, snapshots or new imagery cache.

OSM path endpoints set camera direction only. They do not become surveyed tee/green/pin points, par, handicap, scorecard yardages, FCB targets, carry targets, measured distances or Watch payloads. Approximate layout/source/ODbL attribution is visible with an information/attribution link. Valid independently supplied STRACKA information remains the preferred supplemental source and retains its original expiry and auth rules. A consumed grant does not affect this independent layout route. Stony Ford remains independent satellite overview until independently valid per-hole coordinates exist.

## Rights and precision boundary

Existing provenance labels the owner export ©OpenStreetMap contributors / ODbL. Source background: https://www.openstreetmap.org/copyright and https://wiki.openstreetmap.org/wiki/Tag:golf%3Dhole . These do not prove commercial FairwayMapper export rights, original OSM relation history, source surface membership or survey accuracy. Public/commercial activation is NOT approved by this restoration. Reuse is limited to the already owner-approved Development bundle, with the existing owner gate; no rejected illustrated images restored to normal UI. Ryan's STRACKA permission does not transfer rights to FairwayMapper.

No live FairwayMapper/STRACKA request, new key, subscription, provider spend or licensed-data retention was needed. Fairway surfaces are not filled/assigned by proximity. Existing holes13/17 lack path-intersecting fairway polygons; no missing shape is invented.

## Concurrent discovery work completed

Preserves owner-approved Clubhouse and selector layout. Recent validated one-shot location can be reused (30s preferred, same existing60s acceptance bound), shared GPS lease retained. Identical in-flight searches coalesce; rapid radius changes cancel stale work. Bounded member-local RAM cache of public OpenGolf discovery results only (2min/max8, cleared on background/account/disposal), never licensed STRACKA results. Sanitized GPS/provider/publish/React-commit timings are recorded without coordinates or member identifiers. Virtualized results publish independently of visible native thumbnails (max3); varied decorative fallback visibly says Scenic artwork, never claims to be an actual course photo. No verified actual course-photo registry was found.

Timing tests prove mechanics, NOT actual2–5s physical performance. Last observed upstream OpenGolf500/522 can still dominate a cold search; independent phone stage measurements remain necessary. Existing approved nearby/ZIP/TeeTimes provider, verified links and GPS/SoulWalk/SoulSafe behavior preserved.

## Validation / acceptance

683/683 app tests PASS, TypeScript PASS, full lint PASS (0 warnings), iOS/Android JavaScript exports PASS. Five reuse tests cover18 distinct cameras, exact inverse coordinates, identity/owner denials,18 selectable rows with missing facts and18 independent satellite views; two thumbnail tests and two discovery performance/cache tests supplement existing regressions. Original Clubhouse byte-preservation and Watch/location guards remain passing. Export is a JavaScript check, not a native installation or physical acceptance.

Session5 final v3 source44b71f8 and native candidate6f270a8/parser1a62fe24684c66844fdc0b3e606699e0e804d7afae6b82294537df4360984ef5 retain separate offline review PASS. Installed native1a remains unchanged; no v3 live activation or Watch geometry transport. This JS restoration needs no new native build.

Owner next review: reload existing8086 app → approved Clubhouse → New Round/NearMe or Browse → corroborated Otterkill →18-hole list → several individual holes/Previous/Next, with approximate OSM attribution and no invented distances. Confirm Google attribution in small thumbnails, Fit, Back and compact layouts on the physical phone. Physical new-path PASS is not yet claimed. Public rights review and Stony Ford independent layout coverage remain open. No paid acquisition authorized by this document.
