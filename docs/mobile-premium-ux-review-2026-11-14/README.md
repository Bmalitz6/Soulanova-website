# Premium mobile UX review — November 14, 2026

Open [index.html](index.html) for all seven before/after comparisons. Each iPhone topic also includes 320×568, 390×844 and 440×956 source-rendered captures. Existing safe-area space is approximated in the local browser renderer; these are not native screenshots or proof that the physical clipping issue is resolved.

## What is real in these previews

- Before code: installed-candidate source at `46c4e2c` (runtime `f771927`). After: current isolated Session 3 source. No November14 owner screenshot files were accessible; an asynchronous location question was sent, and implementation continued from the owner's precise feedback.
- iPhone: actual React Native JSX/handlers/styles rendered through an HTML/CSS adapter in a separate headless Chrome process. No existing Chrome/Metro session was reused or restarted. Native layout, gestures, font scaling, safe-area behavior and physical taps need device review.
- Watch: actual new stateless SwiftUI views plus the old committed SwiftUI bodies rendered through macOS NSHostingView, not recreated HTML. Scroll/input plumbing is fixture-only; no WatchConnectivity, GPS or HealthKit session is used. This is a local screenshot-rendering executable, not a signed native iPhone/Watch build. watchOS system clock, bezel, safe-area and platform button differences remain device gates.
- Watch canvas: 211×257 points / 422×514 pixels, matching the Ultra3 display raster in [Apple's technical specifications](https://support.apple.com/en-gb/125095). This does not establish the actual watchOS content safe area.
- Missing Health readings remain unavailable (em dash). Existing member-goal defaults are source behavior, not invented live readings. The synthetic Watch fixture uses hole7 and100yd from the existing accepted test-data shape; it is visibly labeled SIMULATED. No verified par, green center, front or back exists in the current Watch contract, so none is shown.

## Asset provenance

The Golf Home card and compact Explorer header reuse exactly `mobile-app/soulgolf/canonical/assets/premium/hero.webp` (SHA-256 `bc57ff0aa575e9a295ecf2b9b8f0aa372cbbdf3e8eccf30b1a9a6c629c736121`) and the existing approved logo. This is the owner's authorized decorative Clubhouse presentation, not a real course aerial or a new licensing determination. No photography generated, purchased or downloaded.

All18 original Otterkill map/geometry pairs remain byte-unchanged. These are OSM-based interim illustrations with unverified geographic accuracy. Visible attribution remains © OpenStreetMap contributors · ODbL. Front/center/back and surveyed claims remain withheld. The fictional Demo stays a separate explicit selection.

The Home photograph is the unchanged existing `HOME_HERO_PHOTO`; `wellness-photo-existing.jpg` is decoded from the earlier approved local preview's cached image, not downloaded anew. HTML source previews reference existing repository assets and the installed Ionicons font instead of duplicating large media. PNG screenshots and the review index can be viewed without npm dependencies.

## Behavior and privacy boundaries

- One tap from the existing Golf program card still opens Course Explorer. Compact Explore/Bag/Status and Back retain the existing owner-auth navigation controller and member lifecycle.
- The map uses full available width in Preview, including the former64pt reserved lane. Fit/zoom/pan and taps share the same source-coordinate transform; no course geometry or measurement algorithm changed. Non-preview renderer sizing retains its old behavior. All18 actual selection handlers have regression coverage.
- Technical mapping/caddie explanations are collapsed behind details; source/accuracy/GPS disclosure remains visible. No provider call, licensed caching, real Golf GPS, course download or credit use was enabled.
- Watch presentation retains the 30-second/expiry/reachability gates and validated payload contracts. Stale/disconnected/cleared data never becomes a number. No timestamps are renewed by rendering. Active SoulWalk priority/recovery/save logic and all communication files remain unchanged.
- Chair Yoga keeps all36 definitions (12 per level), all ordered12 movements and loop counts2/3/4. No media, narration, resolver URL, object key, entitlement or approval gate is added or bypassed. Discovery still cannot play video.
- HomeHero/ActivityRings/health hooks/permissions/data sources remain byte-unchanged; only the outer Home wordmark/header and Golf card presentation changed. Existing SafeAreaView remains; fixed65pt header padding was removed, a complete line height and bounded shrink-to-fit were added. Physical safe-area acceptance remains required.

## Reproduce

From `mobile-app`: `node scripts/preview-premium-mobile-ux.mjs`.
From repository root: `python3 mobile-app/scripts/preview-watch-ux.py`.
Both tools use local synthetic/missing fixtures and existing assets. No provider network request or running-service restart. The Watch renderer compiles only a temporary macOS SwiftUI capture program outside the repository, without signing or device installation.

## Required before release/install acceptance

Owner reviews these images first. A new combined Development build/install requires separate authorization because Watch SwiftUI changed. After installation: verify wordmark/notch fit on the actual phone; photographic Golf card, one tap, all18 holes/horizontal selector/map controls; all14 Bag clubs and confirmation; compact Status/Back; Yoga levels/expansion/no playback; Watch Golf empty/fresh/stale/disconnected/logout/account switching and SoulWalk active priority. Synthetic tests and source previews do not replace physical acceptance. Do not create a walk or change owner data merely to simulate a pass.

Final additional compile-time gate: complete Watch view, connectivity and timeline files pass `swiftc -typecheck -D DEBUG` against the installed watchOS27 SDK/device target. This emits no signed app or installation; physical runtime/UI acceptance remains pending. Existing Metro/media listener PIDs were verified unchanged from the prior installation receipt.
