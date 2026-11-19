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

## Final owner corrections and reference adoption

The three final owner references are copied under docs/mobile-integration/design-references/2026-11-19-final with SHA manifests and actual source filenames. The exact named individual-hole image is authoritative; the two course references were visually located under their newest ChatGPT download filenames. They remain documentation-only, never app data or public website assets.

The first import incorrectly omitted30 OSM multipolygon fairways because it read only way.geometry. The existing response actually includes closed outer/inner relation members. Corrected snapshots retain these original rings and member references with no new coordinates or fabricated closure:13 additional Otterkill relations and17 Stony Ford relations. Both are validated by the shared topology guard. Actual renderable unique source surfaces: Otterkill146 including22fairways/13multipolygons; StonyFord135 including21fairways/17multipolygons. Both retain18 numbered paths.

Thumbnail fit is now path-led: only actual endpoint-containing tee/green surfaces may enlarge it; unrelated water/fairway context cannot shrink the selected hole. No text appears inside the Hole List cartography. Course-selection Google maps are removed; gold-framed source illustrations or existing explicitly decorative authorized artwork are used. Expanded maps alone use Google SDK satellite, with attribution visible. The selected mapped hole receives a restrained path halo/outline and a non-distance hole badge; OSM context never becomes STRACKA targets. No invented green/carry/GPS values.

Data-bound tee choices show their available published totals and update rating/slope/hole yardages and verified tee-preview coordinates. Duplicate tee controls were removed. Until real authorized provider data is received, missing tee/yardage/rating/slope fields stay unavailable; no sample values are copied from references.

One additional subscribed Overpass query checked available vegetation:164 mapped tree nodes in the larger region, zero inside the two source course boundaries. No fake tree clusters were added. Total Overpass calls6; last successful headers minute59/month19994. STRACKA calls0. The nationwide Course API plan-access and original licensed-data gates remain unresolved, not replaced by fictional geography.

Physical iPhone map capture/SDK projection for1–3 and local navigation passed on the earlier corrected source; final revised cartographic/reference captures are required after the latest delivery. No physical tee/FCB/provider acceptance is claimed from fixtures. Current native directory capability is absent. Watch is locked and bridge walk state is unknown/not reachable; receiver installation is held to preserve a possibly active SoulWalk session, not for another design approval or enrollment.

Final discovery configuration: normal New Round/Tee Times now default to the independent mapped directory with OpenGolf disabled. An optional explicitly supplied backup remains an integration seam, but no failing online fallback is instantiated in the current host. Covered locations search the source snapshot; outside coverage is reported as unavailable rather than a verified empty nationwide result. Final validation714/714 JavaScript tests, TypeScript, full lint and iOS/Android JavaScript exports passed. Native receiver/parser files remain unchanged; no new signed build was needed for these JavaScript-only corrections.
