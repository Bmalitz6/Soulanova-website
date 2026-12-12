# Owner-approved interim Clubhouse + Otterkill restoration

This supersedes the vector fallback as the default Course Explorer presentation. It reuses committed source `b5bfe358f422f0246a0694554f8631ac18d1a1c0`; it does not recreate immersive-review-1.

## Restored screens

- Existing `CountryClubHero` and `PhotoFeature` components with their exact original decorative images/logo. Buttons open existing verified Explorer, session-only Bag and honest GPS/provider status.
- Existing eighteen Otterkill OSM raster/geometry pairs and `OtterkillExplorer`, default Preview-only. Preserve map/export attribution and uncertainty warnings. Phone GPS and source scoring/history writes are not imported.
- Native hole selectors, previous/next, Fit/zoom/pan using existing control rail, collapse/expand caddie and unit controls. Screen transforms are inverted before existing map-coordinate tap math; geometry/raster files are byte-for-byte original.
- Separate Fictional DEMO tab retains the tested eighteen-hole synthetic Explorer; changing source clears prior Watch data. OSM geometry is never relabeled SYNTHETIC or STRACKA.

## Source and distance meanings

| Display | Meaning |
|---|---|
| Clubhouse photos | Original fictional decorative artwork; not course aerials |
| Otterkill map | Existing OSM-derived community map; decorative vegetation is not surveyed |
| OSM Preview distance | Estimate between a user-placed virtual start and selected source-map point; not phone GPS, surveyed green distance or STRACKA |
| Fictional DEMO | Synthetic layout and simulated observations, separately labeled |
| STRACKA | Disabled; no request, paid download, credits or private cache enabled |

Unverified green front/center/back remain withheld. Missing tee data stays unavailable. No placeholder scorecard/history controls or fabricated carry advice added. Bag entries remain session-only and member-gated; no migration/cloud persistence.

## Watch preparation

Debug-only Watch root opens directly to Golf after HealthKit walking-state recovery confirms idle. An active, paused, starting, recovering, finishing or cleanup walk keeps the unchanged SoulWalk screen. Golf has one SoulWalk action and no extra entry menu. Switching to Golf does not start GPS or a workout.

The existing WCSession delegate carries ephemeral messages only. Synthetic and OSM virtual-start estimates have separate allowlisted protocol/source classes. No coordinates, geometry, credentials or member identifiers are transmitted. Original observation time is retained, display TTL capped at30seconds, and source/route/background/logout/unmount clears pending state. No observation appears as zero merely because it is missing. The Watch decoder is pure-tested; source-specific visible labels distinguish OSM estimates from simulated data. Real STRACKA/real GPS protocols are not enabled.

## Validation and installation boundary

-369/369 JavaScript tests, TypeScript and full-app lint pass.
-26 host Swift assertions cover idle/active walking priority and native payload schema, source class, finite bounds, expiry/revision, null/zero and clear semantics.
-Swift syntax parsing and iOS/Android JavaScript exports pass. These do not prove watchOS/iPhone compilation or physical gestures/layout.
-Source receipts: `soulgolf/canonical/SOURCE_MANIFEST.json`, `OTTERKILL_UPSTREAM_MANIFEST.json` and master host manifest. Reversible component patches documented; all eighteen original maps/geometry hashes retained.

No native app build/install, certificate/entitlement/project change, Metro/service restart, provider usage, Production action or upload performed for this restoration. Existing installed binary is the prior candidate; local Metro may serve changed JS naturally, but no device visual pass is inferred.

Separate owner authorization is needed to Development-build/install this new committed iPhone/Watch candidate using the existing team/profiles/pair and Metro8083. Stop for any signing/data-erasure/shared-service requirement. Then verify:

1. Clubhouse photos, all18 OSM maps, source labels, scroll at320/390, Fit/zoom/pan and target placement.
2. Bag access and screen-session behavior; no history/data migration.
3. Idle Watch opens Golf directly; active/paused walking retains priority without creating extra QA walks unless separately approved.
4. Select virtual start+target on phone; matching Watch hole/rounded yards explicitly says OSM map estimate, not GPS. Fictional tab separately says SIMULATED.
5. Missing data, original observation age/staleness, source switch/Back/background/logout and disconnection clear or withhold numbers. Normal sign-ins stay owner-controlled.

Actual physical acceptance remains NOT TESTED for this revision. Existing prior passes remain scoped to their tested binaries.
