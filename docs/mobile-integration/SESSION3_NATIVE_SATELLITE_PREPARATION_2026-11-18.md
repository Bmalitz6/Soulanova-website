# Session 3 — native Google satellite candidate

Owner direction supersedes custom course illustrations. Source baseline 2f14796 / in-app map6ade0eb; installed native1595afd/receipt5b32342 and existing8086 source6ade0eb remain recoverable. Work is isolated in Soulanova-Session3-Premium-Map-Renderer-2026-11-18, branch codex/session3-premium-map-renderer-2026-11-18. No changes to other sessions or Production.

## Implemented in the actual unified app source

- Expo58-compatible react-native-maps **1.29.11**, explicitly PROVIDER_GOOGLE and satellite on both platforms. Official iOS GoogleMaps9.4.0 CocoaPods subspec installed; pod lock pinned. The existing hand-maintained iPhone/Watch project is preserved, not regenerated with prebuild. Xcode resource phase adds only Google's resource/privacy bundles; signing, entitlements, Watch source/embedding unchanged.
- Normal Explore uses existing member course-search UI rather than the legacy illustrated preview. Nearby and City, ST/ZIP search reuse the approved CourseBookingDiscovery/OpenGolfAPI/Zippopotamus implementation, location-on-tap, filters and member/location safeguards. Clubhouse, six tiles, Tee Times links/cards, bag and Watch callbacks unchanged. Historical illustration/source/fixtures remain internal recoverable source, not the normal member map or a new demonstration.
- View course map opens a satellite course overview from normalized provider-reported course coordinates. It does **not** call STRACKA readiness or receive. Existing native STRACKA gateway/secure delivery remains intact; no OpenGolf-to-STRACKA ID guess or paid fallback. Old consumed grants stay consumed.
- Available, normalized course-session holes use the existing18-hole RAM consumer. A native satellite camera fits each selected hole's original permitted coordinates only when EPSG:4326 and exact association/rights reviews are established. Original chain order/grouping retained; outlines are unfilled. North-up is intentional: no reviewed tee/green endpoints exist to establish play bearing. No imagery tracing, invented feature, distance or front/center/back target. Current DTO has no par/yardage/GPS facts; the UI honestly shows unavailable.
- Current live contract remains **provider-geographic-unconfirmed**. It is rejected for Google georeferenced overlays; SDK adoption is not datum evidence. A course overview is not a verified selected-hole display. No retained/expired STRACKA payload is used.
- Native Google attribution remains unobscured; map controls and golf information sit outside map bounds. iOS open-source notices come directly from GMSServices. Android SDK legal-notice/disclosure acceptance remains a native-build gate. Google terms/privacy links provided. App location layer disabled; course discovery alone requests location on tap. SDK camera viewport communicates location to Google; this is not claimed to be wholly local.
- Original RAM/session expiry, background/logout/account/course change/revocation remain enforced. Losing source session removes overlays and remounts/disposes derived licensed camera state. No custom tile cache/download/screenshot export/Google geocoder/Places/Routes/Street View/Aerial View/Map Tiles APIs. Watch does not receive Google tiles or polygons.

## One consolidated Google Cloud setup action

No Google Cloud authenticated administration is available here; no keys are present in the authorized existing local configuration. Billing, API enablement and key restrictions are therefore **UNVERIFIED**, not presumed enabled. No account or billing changes were performed.

Owner/operator: select/create the Soulanova Google Cloud project, link its billing account, enable **Maps SDK for iOS** and **Maps SDK for Android only**, then create two separate app-restricted keys:

1. iOS key: application restriction `com.soulanova.wellness`; API restriction Maps SDK for iOS only.
2. Android key: application restriction package `com.soulanova.wellness` plus the actual reviewed signing-certificate SHA-1; API restriction Maps SDK for Android only. No Android signing fingerprint is invented; Android build/signing validation remains pending. iPhone preparation can proceed independently with its key.

Enter keys locally in ignored `mobile-app/.env.google-maps.local` (already prepared empty,0600), never chat. The operator runs the reviewed local preparation script; owner need not execute Terminal commands. Script writes only ignored0600 `ios/GoogleMaps.local.xcconfig`. Existing iPhone build uses that file through `-xcconfig`; Info.plist expands the build setting and AppDelegate initializes Google before React Native. No key is committed or printed. Dynamic Expo config supplies official plugin settings for Android/future generated builds without regenerating the existing Watch project. Cloud restriction metadata must be checked before installation; key syntax alone is not verification.

Official pricing currently lists standard **Maps SDK** usage as unlimited/no cost. Billing is still mandatory, and this does not promise all Google services are free or that budget alerts enforce a spend cap. No paid subscription, Cloud billing activation or SDK map request occurred during this task.

## Physical acceptance / remaining gates

Not installed or hot-delivered: the existing client lacks Google Maps native code; Metro reload cannot install a native SDK. Existing8086 PID179 stays unchanged; no new/restarted Metro. Once keys/restrictions and reviewed native build pass, prepare the in-place Development installation using8086. Do not point an old client at missing native code/dependencies or interrupt another worktree's shared node_modules.

Owner's required path remains Clubhouse → Courses Near Me → Otterkill → holes1–18 → results → StonyFord → holes1–18. Satellite course-level viewing and verified golf geometry are separate acceptance gates. Full hole acceptance needs Session5's reviewed OpenGolf→STRACKA identity association, datum/bounds evidence and a separately authorized fresh transient course response. Both previous paid allowances are consumed and source expired. No new request, grant, credit evidence exercise or Watch retention repeat is authorized here.

## Licensing/source references checked

- https://docs.expo.dev/versions/v58.0.0/sdk/map-view/ — native wrapper, per-platform restricted keys, rebuild requirement.
- https://developers.google.com/maps/billing-and-pricing/pricing — Maps SDK SKU unlimited; other Google services have separate pricing.
- https://developers.google.com/maps/documentation/ios-sdk/policies — attribution, no tile export/scraping/tracing/custom cache; privacy and legal notices.
- https://developers.google.com/maps/documentation/ios-sdk/overview — billing/project setup and SDK data transmission.
- https://cloud.google.com/maps-platform/terms — applicable Google terms; no general right to copy/re-distribute imagery.
- https://golfintelligence.com/terms-of-use/ — in-app Normal Use/required map-rendering third-party exception, source ownership and plan limits. Session5 specific interpretation `4e2e10a` permits minimum viewport/local unfilled internal map interpretation, not a new Google-specific Ryan statement or commercial/public release approval. Existing Ryan internal-development scope/shorter no-store lifecycle preserved; Google basemap is not STRACKA imagery.

## Validation scope

611/611 automated JavaScript tests, TypeScript/full lint, iOS/Android static exports PASS. Internal source-component tests stub the native map, verify real Google provider/satellite props and native-missing failure behavior; they are not physical satellite screenshots. iOS Pods install122 dependencies/GoogleMaps9.4.0 PASS. Swift parse and iPhone SDK typechecks for bootstrap/API/notices PASS. Full unsigned unified iPhone/Watch simulator build PASS (no global SDK override, no signing, install or Metro launch); no physical/native Android build PASS is claimed. Dependency audit reports9 moderate dependencies (HealthKit/Expo/ESLint/minimatch graph), zero high/critical; Maps is not a named advisory package. No dependency-wide auto-fix performed.
