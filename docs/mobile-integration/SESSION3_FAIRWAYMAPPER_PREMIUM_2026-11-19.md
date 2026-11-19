# Session 3 — actual FairwayMapper data and native premium correction

Owner rejected the 11:57–11:59 iPhone presentation. This implementation is a new Development review candidate, not visual acceptance.

## Actual acquisition and rights

The owner-authorized private credential was read server-side from its permission-0600 local file; it is absent from application source, data and bundle. No key is printed. Official API documentation: https://www.fairwaymapper.com/api/overpass and https://www.fairwaymapper.com/api/course ; public schema https://www.fairwaymapper.com/openapi/course-api-v1.json .

Authenticated Course API search returned HTTP 403, `not_available`: “The Course API is not open to this plan yet.” This is a subscription-feature access restriction, not a reason to bypass it. Its documented nearby/search/full-geometry endpoints therefore remain unavailable under this key.

The separately metered subscribed Overpass API succeeded at https://api.fairwaymapper.com/api/interpreter . Two actual successful responses supply both course regions (422 returned elements; normalized course-contained features169 Otterkill/154 Stony Ford) and a regional directory (449 raw elements,384 named non-driving-range courses). Both course datasets contain18 explicitly numbered source hole paths; Otterkill9fairways/19greens/47bunkers/8water hazards/50tees, StonyFord4fairways/18greens/54bunkers/5water hazards/37tees. Unassigned surfaces remain cartographic context, not verified hole ownership or GPS targets. Node pins are not promoted to targets.

Five distinct Overpass queries total: geometry and regional directory succeeded; US area, continental bounds and world bulk queries timed out/incomplete. No automatic retries. A timeout/remark was never accepted as a genuine empty result. Last successful quota headers: minute remaining59, month remaining19995. Official docs state429 limits rather than overage charging; no subscription/tier/purchase changes. No STRACKA call or credits.

FairwayMapper documents OSM mirror results under ODbL1.0. Data snapshots retain response SHA, source URL, OSM timestamp, source feature IDs/tags/coordinates and attribution. Derived OSM database offered under the same license; see mobile-app/soulgolf/fairwaymapper/data/LICENSE.md and https://www.openstreetmap.org/copyright . No STRACKA payload, Google tile cache or expired licensed response is included. Country-wide Course API activation is still a provider-access dependency; this384-record snapshot is explicitly regional, never advertised as complete nationwide coverage.

## Actual app changes

- Both reviewed course identities select actual new source paths/context instead of relying exclusively on the earlier owner export. Original export/art/review archives remain intact as rollback.
- One reusable PremiumCourseThumbnail draws validated source polygons with layered inks, subtle shading and decorative surface textures; no invented geographic features. Complete horizontal source path plus bounded local context fits in a padded gold frame. Attribution is shared on the Hole List rather than repeated inside thumbnails. No aerial claim for cartography.
- The native map used mount-only initialCamera while the parent learned its actual remaining viewport afterward. Camera synchronization now explicitly reapplies the latest measured, bearing-adjusted fit after native readiness/layout, deduplicates unchanged renders and preserves manual pan/zoom. Fit uses the latest measured framing. Native pointForCoordinate pixel bounds and actual screenshots, rather than pure math alone, are required evidence.
- Expanded mapped path is thinner; oversized attribution moved from above the map to a compact shared footer. Actual tagged par/handicap may appear where STRACKA is unavailable, under OSM provenance. Missing tee yardage/rating/slope remain unavailable.
- Shared discovery in New Round and Tee Times searches the384-course licensed snapshot immediately for covered locations/name matches, independently of OpenGolf. Source centroids are approximate and radius-filtered; public/private metadata keeps FairwayMapper/OSM provenance and never grants booking eligibility. Existing official booking/account/calling allowlists unchanged. Online fallback is retained outside snapshot coverage; nationwide reliability is NOT claimed.
- Server-only exporter validates credential permissions, HTTPS fixed endpoint, response bounds and incomplete-query rejection; no automatic requests from that script and no provider key in mobile.

## V3 / physical gates

Session5 confirms e66/1a62 receiver contract unchanged. New two-tee fixture verifies selected total/rating/slope/hole yardage and preview ranges republish in the same original lifetime, without another acceptance/request. Actual source FCB markers are supported; no committed verified bunker/water carry/near/far semantics exist. Those distances remain blank, not inferred from centroids or arbitrary outlines.

Physical inspector verified the current iPhone has the complete receiver but lacks the directory capability, so e66 is not installed yet. Existing reviewed signed e66 artifact remains ready. Watch is locked; active-SoulWalk completion must be known before replacing a companion. Owner was asked only that specific lifecycle question; no new pairing or spending approval requested. Actual native screenshots/installation and comparison results are recorded in the delivery receipt after implementation validation; tests alone do not establish physical acceptance.

## Physical discovery and visual correction follow-up

Actual iPhone inspector timing recorded48 regional results, GPS/location133ms, directory13ms, publish322ms and list committed361ms. This is a physical app observation for the snapshot coverage area, not nationwide or live-provider performance.

Actual Hole List capture exposed an empty-callout state update loop missed by source-only tests. Empty default labels are now stable; repeated empty/identical projection results preserve React state identity. Wide compact rows use actual Google SDK aerial previews where available/visible, retaining each SDK attribution, with the reusable source-backed cartographic treatment as the independently loaded fallback. Their layout remains the approved forest/ivory/gold design. No screenshot or tile cache is used for thumbnails. A native screenshot after the correction, comparison and repeated navigation are required before claiming that warning resolved on device.
