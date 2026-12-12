# Home → SoulGolf direct-entry review

These are **source-rendered browser previews of real JSX with mock native/auth/health boundaries**, not physical iPhone screenshots or real member-auth acceptance. No owner readings or private credentials appear. Health readings are unavailable fixtures, with existing default goals.

- [Home card + approved tagline,390px](home-to-golf-390.png)
- [Direct Explorer + photographic header,390px](explorer-header-390.png)
- [Scrolled interim OSM map + Fit/zoom,390px](explorer-map-390.png)
- [320px Explorer](explorer-header-320.png)
- [430px Explorer](explorer-header-430.png)
- [Measured one-action evidence](validation.json)

The actual Home card handler, existing server-user verification boundary and mounted Host controller are exercised with synthetic authentication: one card action produces verified `view:'courses'`. There is no Clubhouse landing-card action. Compact Explorer/My Golf Bag/GPS-provider controls remain; Back exits Explorer to Programs, while secondary screens return to Explorer. Busy controls fail closed and late snapshots cannot republish after exit. Physical acceptance remains pending.

## Header and imagery provenance

The header uses the original bundled `assets/premium/hero.webp` (SHA256 `bc57ff0aa575e9a295ecf2b9b8f0aa372cbbdf3e8eccf30b1a9a6c629c736121`) and original logo. This is existing owned fictional/decorative photographic-style Clubhouse artwork—not a photo of Otterkill and not course/aerial data. The solid green brand block is absent; an unobscuring background image and bottom black gradient frame readable branding. A neutral loading background sits behind the image only. No artwork generated, purchased or recolored.

## Realistic course presentation — exact current limit

| Existing input/capability | What it establishes |
|---|---|
| Clubhouse decorative photo | Legitimate branding presentation; cannot supply map coordinates or yardages |
|18 Otterkill OSM raster/geometry pairs | Approved interim community-map preview; illustrations/vegetation are not surveyed aerials |
|immersive-review-1 image | Static fictional visual direction; no geographic transform or working map measurements |
|Existing reviewed-image renderer | Supports a legitimately supplied in-memory PNG/JPEG tied to the correct course/hole, reviewed geographic extent, source rights and original expiry |
|Session4 real-data preparation | Default-closed delivery scaffolding; no validated real course/aerial image supplied to this app |

Shortest legitimate path to realistic maps: Session4 supplies a valid authorized course/geometry package **and independently permitted, hole-matched georeferenced aerial imagery**, then the existing image renderer can display it under the verified account/device/transient-lifetime boundary. Latest committed Session4 specification `2dbd1e4`/handoff `f8febef` establishes scorecard/GPS-reference/shape paths but no confirmed aerial URL, raster, tile template or image-to-world transform. Valid returned polygons can support cartography; they do not guarantee photographic realism. Course GPS/scorecard tester permission alone does not establish aerial-photo rights. No guessed endpoint, invented extent, decorative image masquerading as a map, expired-data replay or new paid request is used. Existing license/credit/retention gates remain closed; no new vendor inquiry required for these UI changes.

OSM remains clearly labeled INTERIM; user-placed virtual-start distances are map estimates, not phone GPS/STRACKA. The fictional demo remains separate. All18 original assets/geometry and functional controls are preserved.

## Validation and installation boundary

Source previews at320/390/430 show the photo, map and all18 hole buttons without horizontal overflow. Unit tests demonstrate one-action navigation and private/busy/Back safeguards. TypeScript, lint and iOS/Android JS exports are checked separately; none is physical iPhone proof.

No native build/install, Watch source change, Metro restart, provider/credit request, Production change or upload. HomeHero/App/wellness/activity-ring source is unchanged. Reproduce screenshots from mobile-app with `node scripts/preview-soulgolf-direct.mjs`; uses an isolated temporary Chrome profile, cached approved Home photo and bundled assets, no Metro server or owner browser profile. Native Watch installation remains separately authorized; navigation/header changes themselves are JavaScript-only.
