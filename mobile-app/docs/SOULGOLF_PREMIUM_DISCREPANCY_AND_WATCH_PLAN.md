# Existing premium presentation discrepancy — evidence and minimal correction

Investigation only. No runtime, assets, Watch source, local configuration or service changed. No replacement design created.

## What the committed evidence establishes

| Experience | Verified source | Functional status |
|---|---|---|
| Standalone Clubhouse/photographic-style cards | Session4 `App.tsx`, `Dashboard.tsx`, `Premium.tsx`, `theme/assets.ts` | Existing React Native presentation/navigation. Decorative images are original generated fictional artwork, not venue photos or maps. Standalone app also has an OtterkillExplorer route using existing OSM-derived map assets. |
| Approved immersive visual direction | `e8b8b0b`, `docs/course-explorer/immersive-review-1/soulgolf-immersive-390.png` and `fictional-cartography.png` | STATIC design study. Controls drawn into PNG. The compositor is not a running native map; source explicitly states no geographic transform/distance capability. Later approval of direction does not make the PNG georeferenced. |
| Interactive immersive implementation | `b5bfe358f422f0246a0694554f8631ac18d1a1c0` | Compact native selectors/controls/caddie panels and optional reviewed image layer; demo intentionally uses authored fictional vector fallback with no supplied aerial. |
| Unified installed candidate | `13af9cbba537a84d9d7fd3de2d1201a6026ba87c` | Host mounts CourseGroupDemo directly, with Watch snapshot callback. It does not mount standalone Clubhouse/Otterkill routes or pass reviewedImagery. |

The committed standalone launch instructions use port8094 with two routes selected by its standalone DEMO flag. Unified8083 directly mounts the synthetic entrypoint; it does not read that standalone flag. Historical documentation proves available code/routes and launch instructions, not which viewport the owner actually had open in a past Metro session. No captured live session establishes that the approved photographic study ever ran as an interactive aerial map.

## Exact current path and cause

`SoulGolfHostScreen → CourseGroupDemo → ProviderVector → reviewedImage(undefined, ...) → null → ProviderMapArtwork vector surface`.

- Current CourseGroupDemo and ProviderHoleMap match pinned b5bfe35 byte-for-byte after reversing the documented HostPresentation import adaptation.
- Current8083 returns the interactive immersive label, reviewed-image boundary and explicit vector-fallback code, HTTP200.
- The static immersive background is absent from both upstream runtime input and unified asset closure. This is deliberate in b5's handoff, not an image lost by the native installer.
- No reviewed image is passed. Image rejection, expiry, load failure, native signing, stale Metro and a hidden aerial flag are not the cause of this observed path.
- `assets/premium/hero.webp` and related decorative assets ARE bundled, but the unified text-card landing does not mount the standalone CountryClubHero/PhotoFeature components. This is a separate presentation-integration gap; restoring them can improve the entry page but cannot provide a photographic hole map.
- Existing Otterkill map image inspected: OSM-style/decorative vegetation expressly marked not surveyed. It is not the photographic immersive reference and not STRACKA aerial imagery. It must not be substituted as though it were the approved aerial.

## Smallest corrective plan — reuse, do not redesign

1. Restore the exact existing standalone Clubhouse hero/photo-card presentation around the current verified host actions, retaining prominent Beta/decorative labels and current owner gate. Do not import its standalone auth/storage/provider/offline controls. Existing assets and components suffice; no new generated artwork or purchased media.
2. Preserve the existing compact selectors/map controls/caddie hierarchy from the approved reference. Do not describe the current rejected vector treatment as owner-approved.
3. For a FUNCTIONAL photographic map, supply the existing renderer with a legitimately authorized, hole-matched, georeferencing-reviewed image and valid source geometry/lifetime. Session4 has not supplied that package. Do not set fake review flags/extent or use the static fictional PNG for tap-to-distance.
4. If the owner wants the exact photographic reference visible immediately, expose that existing artwork only as an explicitly illustrative, non-measuring preview; do not present its drawn controls as working controls or send distances derived from it to Watch. This requires confirming that limited presentation scope, not approving a replacement design.
5. Validate the chosen reuse at320/390px and keep working Bag, holes, auth/GPS/Watch protections. No rebuild/install until the owner accepts the exact corrective scope and separately authorizes any necessary native change. Phone-only presentation changes normally require JS delivery, not native rebuilding.

No runtime restoration was silently applied during this investigation: the map's missing authorized imagery is a real input gap, and a decorative landing restoration alone would not satisfy the owner's map feedback.

## Proposed direct-to-SoulGolf Watch dashboard (not implemented)

- Default directly to the read-only Golf dashboard in this private Development Beta when no SoulWalk workout is active. No extra Golf menu/selection sheet.
- Prominent `SoulGolf · DEMO`, current hole, large simulated target yards or `Select target on iPhone`; persistent SIMULATED classification.
- Compact connected/disconnected and fresh/stale/last-observation indicators. Hide numeric values when expired, invalid, cleared or disconnected. No automatic refresh of measurement time.
- Visible single `SoulWalk` action opens the unchanged walking screen. If a walk is active/starting/paused/recovering, retain SoulWalk foreground and never pre-empt it on an incoming Golf message.
- Same existing WCSession delegate/message protocol, owner/auth/source invalidation, no persistence, GPS or Health workout introduced. Phone logout/background/exit clears; no new source class implied.
- Actual Watch menu/source is unchanged. Native build/install authorization is required after implementation. Previous basic Watch acceptance does not prove this new dashboard or Golf synchronization.
