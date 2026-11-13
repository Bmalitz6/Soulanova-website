# Session 4 → Session 3 committed mobile handoff, v1

Repository/worktree: `/Users/bob/Documents/Soulanova/SoulGolf-Build1/integration/course-explorer`.
Branch: **`integration/stracka-course-explorer`**.
Implementation checkpoint: **`66154b64e78fe8c30e1a1150c6a260131436fd00`**; this handoff adds stable exports, named props, packaging inventory, host lint corrections and integration tests. Map camera/target resets are derived from source/layout identity instead of effect-driven state changes; the DEMO memo no longer reads the clock. These changes preserve the same GPS and expiry restrictions. Pin the final handoff commit supplied with the Session 4 delivery message; do not import working changes or treat a moving branch as immutable.

Session 3 baseline supplied by owner: `b10f80bc38780cf795ebe117efe8f0d053f75cc8`, 95 tests reported by Session 3. Session 4 has not rerun those host tests. Session 3 subsequently reported its isolated import of 66154b6 with 98 tests, TypeScript and package exports passing. It reported and documented two presentation import adapters (SectionHeading/StatusPanel) to exclude unrelated photo/Clubhouse assets; these are host-local adaptations, not an unchanged canonical file hash. No host worktree was changed by Session 4.

## Stable exports

Core entry: **`src/integration/courseExplorer.ts`**.

```ts
export { ProviderHoleMap, ProviderVector }; // same component; legacy name preserved
export type ReferenceMarker = { coordinate: Coordinate; label: string };
export type ProviderHoleMapProps = {
  courseId: string;
  fetchedAt: number;          // original source retrieval time, epoch milliseconds
  hole: Hole;                // already normalized/reviewed, never a raw STRACKA DTO
  source: string; license: string;
  fix: Fix | null;           // caller-owned foreground GPS only
  now: number;               // current clock; update while focused/foreground
  unit: Unit;               // 'yd' | 'm'
  clubs: Club[];             // actual member-entered carries; empty is valid
  expiresAt: number;         // explicit original permitted deadline, no default TTL
  referenceMarkers?: ReferenceMarker[]; // observations, never inferred green targets
  demo?: boolean;            // presentation label only; does NOT relax GPS/review gates
};
```

Other exports:

- `parseCourseGroupDetail(input: unknown, review: GroupReview): DocumentedCourseGroup`.
- `normalizeCourseGroupSelection(group, review: SelectionReview, provenance: Provenance, now?, demo?)`: selected course/tee normalized record plus source review metadata. Review parameters are attestations, not permission flags granting a license. Source/units/topology still require evidence.
- `courseGroupSelectionId(publicId, courseId: SourceId, teeId: SourceId)`; IDs preserve string-vs-number identity.
- `providerMapData(courseId, hole, source, license, fetchedAt): HoleMapData | null`.
- `COURSE_EXPLORER_CONTRACT`; types `SourceId`, `GroupReview`, `SelectionReview`, `DocumentedCourseGroup`, `GroupCourse`, `GroupTee`, `GroupGPS`, `Coordinate`, `Hole`, `Fix`, `Club`, `Unit`, `Provenance`, `ShapeApproval`.

Authoritative types are re-exported from source; import them instead of recreating DTO interfaces. The contract joins root group → selected typed course → selected typed tee → strict integer holeId → GPS items. Each tee hole keeps original GPS array indices, its own reference observations, par and published yardage. GPS-measured distances are geodesic and separately labeled. Numeric GPSType values remain unsupported. Shapes require explicit reviewed topology; no inferred green front/center/back or pin.

Synthetic-only entry: **`src/integration/courseExplorerSynthetic.ts`**.

- `CourseGroupDemo`: complete offline native screen, session-only bag and simulated GPS.
- `makeExplorerFixture()`: 18 fictional North holes with five geometry kinds; two tees; a separate unmapped nine-hole South course.
- `makeCourseGroupFixture()`: original limited one-hole geometry fixture retained for regressions.
- `demoCourseGroupSelection(raw, courseId, teeId, fetchedAt, now, includeReviewedShapes?)`, `DEMO_GROUP_REVIEW`.
- `syntheticFix(hole, state: DemoGPSState, now)`, with `ready | stale | inaccurate | unavailable`.

The synthetic entry is a separate opt-in import. Its data and fixture approvals MUST NOT enter the member course catalog, genuine provider imports or real course provenance. No real STRACKA data is bundled.

## Dependencies and packaging

`MOBILE-HANDOFF-MANIFEST.json` enumerates **32** transitive source/asset files with SHA-256 and byte counts. Static inventory regeneration: `node scripts/course-explorer-handoff.mjs`. It rejects backend/private directory traversal and unresolved dynamic asset imports. It reads public source and bundled assets only, not owner configuration or provider responses.

| Peer | Validated source version | Scope |
| --- | --- | --- |
| React | 19.3.0 | core and demo |
| React Native | 0.88.1 | core and demo |
| react-native-svg | 15.16.0 | core map/icons |
| expo-status-bar | ~58.0.4 | standalone synthetic preview only |

Source app uses Expo ~58.0.21, TypeScript ~6.0.3 and @types/react ~19.3.0. Domain files use explicit `.ts` imports: preserve the host's bundler resolution and `allowImportingTsExtensions:true` with `noEmit:true` or equivalent verified settings. Tested versions are a compatibility record, **not authorization to upgrade the host SDK or native dependencies**. Session 3 must check its installed SDK/React/RN/SVG peers, typecheck and bundle in its own isolated package before mounting. No additional native permission or paid dependency is required for a fixture import.

Core needs React/RN/SVG. The full synthetic entry adds status-bar only. This closure requires **no expo-location, AsyncStorage, Supabase client, provider adapter, private bridge, credential store or HTTP client**. Premium presentation modules transitively reference the authentic logo, existing decorative assets and an approved OSM Otterkill Hole 1 asset. They do not contain licensed STRACKA data; preserve asset provenance/attribution and hashes. These extra static assets are listed so they are not mistaken for missing package files.

Import plan, performed by Session 3 in its own authorized isolated candidate:

1. Inspect a clean committed host checkpoint and pin the final Session 4 handoff SHA. Review `MOBILE-HANDOFF-MANIFEST.json`, this contract and the cache clarification. Do not merge the entire SoulGolf app or replace host files.
2. Stage only the manifest closure under an isolated namespace such as `src/features/soulgolf-canonical/{src,assets}`. Preserve relative layout and exact file bytes so asset requires resolve. Do not overwrite existing host `src`, assets, branding, Watch or original maps. Reuse pre-existing identical approved assets only after verifying hashes.
3. Verify every copied file against the manifest. Host-specific build configuration belongs to Session 3; don't copy this project's `App.tsx`, `index.ts`, app.json, package.json, launcher, `.expo`, generated dist, developer tools or private directories.
   If retaining Session 3’s already reviewed presentation adapters, verify canonical input hashes first, then record the explicit adapter patch and output hashes. Keep domain/GPS/cache behavior and public component props unchanged. Rerun host rendering/lint/type checks; do not overwrite its adapters or pull unrelated assets back in silently.
4. First import the synthetic entry into an unmounted/local test route. Run its tee/hole/navigation/Bag/GPS-state checks with no auth or provider service. It reads/writes no member storage and requests no device GPS. Explicitly label all output DEMO.
5. For a reusable map view, inject only host-approved normalized data and services. Reset/unmount the keyed view on account, course/tee, hole or data-version change. Preserve the source-scoped course ID in round association. Display scorecard metadata separately from map-selected distance.
6. Run host typecheck/lint/regression and iOS/Android bundle checks. Obtain owner physical iPhone/Android acceptance. Import readiness does **not** remove the host's mounting, Beta signing or release gates. Session 4 performs no import, merge, push, build install or deployment in Session 3's worktree.

Example map invocation (host owns all values):

```tsx
<ProviderHoleMap
  key={`${memberSessionRevision}:${course.id}:${hole.number}:${provenance.version}`}
  courseId={course.id} hole={hole}
  source={provenance.attribution} license={provenance.license}
  fetchedAt={provenance.fetchedAt} expiresAt={provenance.expiresAt}
  fix={foregroundFix} now={foregroundNow} unit={memberUnit} clubs={memberBag}
/>
```

Do not generate a new real `expiresAt` on render, navigation, normalization or cache hit. The component hides expired maps/yardages but cannot erase data owned by the host; the host must clear it and destroy any permitted device-cache keys on expiry/revocation.

## Ownership boundaries

| Area | Owner / requirement |
| --- | --- |
| Member authentication and entitlement | Host Session 3/Main app. Verified account + installation binding, authenticated session revision, logout and stale-request rejection. No auth UI/client inside the map. |
| Provider credentials, authorization and credits | Secure backend/owner-authorized workflow only. No provider token in mobile code, environment, URL, logs or props. Existing paid-request ledger is immutable; this package has no request capability. |
| GPS | Host's exclusive foreground/focus location lease. Supply `Fix|null`; stop on blur/background/sign-out and prevent duplicate watchers. The view neither asks permission nor starts a watcher. Production accuracy/freshness/mocked-fix/2 km safeguards remain enforced. |
| Member bag and rounds | Host's account-isolated stores. Inject entered carries; empty/blank carries yield no fabricated advice; putter excluded. Synthetic preview uses its own memory-only bag. Do not mix licensed course geometry into ordinary round persistence. Clarify any retained provider-derived scorecard fields separately. |
| Licensed-data lifecycle | Host must enforce original authorized deadline, clear UI/source memory on expiry/account switch, and reject stale async completions. No server/platform course caches or payload logs. Real device retention and native cache remain disabled pending provider and secure-storage gates. Thirty days is not approved. |
| UI/map engine | Session 4's reviewed source: normalized geometry boundary, projection, hit testing, selected marker/line, yardages, estimate and fallbacks. Does not establish surveyed accuracy, imagery rights or real-course coverage. |
| Main navigation/mounting | Session 3. This package exports a map and synthetic preview, not a complete injectable member search/auth/round route. No host entry was mounted by Session 4. |

## Validation and import-readiness

Prior implementation checkpoint: 457 tests, TypeScript, 320/390 iOS/Android Fabric-host interactions and normal/DEMO iOS/Android exports passed. Handoff validation adds manifest/hash and public-export checks and runs the rendered harness **through the stable entrypoints**. Final results are in `MOBILE-HANDOFF-VALIDATION.md`.

Native-host tests use mocked GPS/storage/network, not a physical iPhone. Synthetic `ready` is a fixture, not a location-accuracy claim. Approved Otterkill images remain unchanged. A real course test still requires the precise provider/device/proxy/retention and owner-local schema gates in `EXPLORER-DEMO-2.md`; no licensed request, credit or cache is enabled by importing this code.

Session 3 can safely **review and import this pinned source into its isolated test package** after dependency/hash validation. It must keep real data, caching and host release/mount gates closed. There is no Production approval.
