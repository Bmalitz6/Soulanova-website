# Interactive immersive Course Explorer1

The owner approved immersive-review-1's **visual direction and compact layout**, not fictional geography as a real map. This implementation applies those layout choices around the working V2 engine. The approved static bitmap remains a design reference and is deliberately **not imported as a map**.

## Built

- Authentic existing Soulanova logo; distinct **IMMERSIVE EXPLORER1 · SIMULATED** standalone build label.
- Compact selected-hole/previous/next and tee header above the map. Expand hole/course/tee pickers when needed. Available9/18 configurations and selected tee-specific scorecard values remain provider/fixture sourced.
- Compact Preview/Live/Start/Target controls;44pt icon controls down the right edge for Fit, zoom and pan. Fit includes every mapped feature plus selected planning endpoints and reserves64pt for the rail. Width/height changes reproject preserved coordinates. No cropping or pixel-based distance logic.
- Collapsible yardage + personal caddie panel. Target distance stays visible when collapsed; configured personal carries, putter exclusion, zero/empty/beyond-bag handling and unit conversion remain. Source/GPS diagnostics are in Details; simulated/live-origin labels remain visible.
- Front/center/back use only explicit reliable authorized hole targets. Geometry and field names alone never create green targets. Invalid/stale/poor GPS or unsupported targets withhold values. Preview values are map estimates from virtual start, never phone GPS.
- Optional reviewed-image layer with precise EPSG3857 extent placement, matching camera/projection for vectors/targets. No image download, URL credential, provider request or cache adapter is introduced. Local in-memory pixel retry cannot consume credits. Loading/error/expired/unreviewed images fall back honestly to source vectors.
- Session3-coordinated optional synthetic snapshot callback, independently committed4754dc9. See SNAPSHOT-CONTRACT.md. Final layout also prevents listener identity changes from causing re-publication/host state loops. Rerenders/clock/zoom/Fit/panel toggles do not extend sampledAt.

## Important real-data limitation

**No validated real STRACKA course payload or aerial frame has been supplied to this build.** It currently shows an explicit synthetic vector fallback in the standalone demo, not the photographic concept as if it were a real course. Approved Otterkill map images remain byte-for-byte unchanged in their existing route. No expired provider cache was recovered, second paid request attempted, or licensed dataset inspected by an agent.

Actual realistic imagery requires a permitted independently georeferenced image supplied by the authorized host workflow. Existing STRACKA GPS/scorecard work does not prove an aerial-photo entitlement. The memory-image contract is not a mapping of an undocumented STRACKA image endpoint. A future frame needs reviewed identity, source rights, geographic extent, original lifetime and an installation permitted to display it. No blanket/general private-development reconfirmation is requested; only the specific unresolved data/access/retention/billing gates remain. Existing one-course request accounting is untouched. No new spending or vendor inquiry occurred.

## ReviewedHoleImagery boundary

Optional `ProviderHoleMapProps.reviewedImagery` is an attested render input, **not authorization**:

- Unique immutable imageId; exact courseId/hole; sourceKind STRACKA, USDA-NAIP or SYNTHETIC; visible attribution/license; EPSG:3857 extent covering this hole's source geometry.
- PNG/JPEG base64 in-memory pixels only, max8MB. Network/file URLs, SVG, query tokens, unsupported CRS or mismatched extents are rejected. No browser/provider secret can be loaded through an image URL.
- Original fetchedAt/expiresAt; no future fetch time, expired image or deadline beyond course-source expiry. No hardcoded30day retention or deadline extension.
- `displayPermitted:true` and `georeferencingReviewed:true` attestations must come from a legitimately permitted upstream workflow. Do not fabricate them. SYNTHETIC is accepted only in demo; real-source images only outside demo. Native buffer lifetime/physical behavior still requires host/device validation; this component is not an encrypted licensed cache or secure-memory deletion guarantee.

Image IDs must change when pixels/georeferencing change. Caller owns source/account teardown, permitted transient buffers and any separately approved device retention. On source expiry the image is removed from the rendered tree; no auto-refresh occurs. Backend credentials and no-store/no-platform-cache proxy rules remain unchanged. Never feed licensed image/payloads into agent preview scripts.

## Session3 import — separate review

Exact runtime pin is in the additive master handoff; source hashes and peers are in INTEGRATION-MANIFEST.json (core MOBILE manifest plus optional mock adapter). No dependency added. Original required V2 props stay unchanged; two additive props are onSnapshot and reviewedImagery. New core exports are snapshot listener/event and reviewed-image types. No route, app root, authentication, GPS lease, user storage, backend, Watch signing or Production change is implied.

Stage exact source in Session3's own review branch; retain HostPresentation imports for StatusPanel/SectionHeading and record adapted hashes separately. Do not copy this root App/index/launchers/configuration into its host. Keep the accepted mount/default-OFF/owner gates until separate review. Host owns account/source cleanup, real GPS permission/lease/clock, member bag persistence, permitted retention, Watch transport/revisions/shorter30s TTL. The default synthetic demo has no real GPS, provider or member-storage access.

For Watch: callback publishes only DEMO:+CC0 primitive synthetic events. No real/OSM/licensed data, coordinates or imagery is sent. Clear before transitions, on invalid/expired/missing state and unmount. Host converts meters to yards once; a null is not zero. Do not infer phone state from siblings. No Watch source is modified or panel activated here.

## Review without interrupting Metro

Use committed rendered gallery first: ../previews/course-group-preview-320.png and390.png; premium-hole-map-320.png and390.png are scrolled views. These are source-rendered mock-native previews of the **vector fallback**, not real aerial/iPhone/GPS proof. Existing immersive-review-1 remains the approved photographic art-direction reference.

Only after owner/Session3 coordinates8094:

```sh
cd /Users/bob/Documents/Soulanova/SoulGolf-Build1/integration/course-explorer
EXPO_OFFLINE=0 EXPO_PUBLIC_SOULGOLF_GPS_HARNESS=0 EXPO_PUBLIC_SOULGOLF_COURSE_GROUP_DEMO=1 node scripts/start-course-explorer.mjs --lan
```

No Metro was launched/restarted by this work. Test pickers, all18 holes/two tees, manual start/target, zoom/pan/Fit, rotate/resize, collapse/expand, My Bag and Details fixture states. Observe SIMULATED, unavailable green ranges and explicit vector fallback. Shared GPS engine/current member data and immutable V2 package remain intact. No Production, TestFlight upload, signed build, push, merge or deployment.
