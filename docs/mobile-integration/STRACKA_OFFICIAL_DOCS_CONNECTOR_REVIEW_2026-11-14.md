# Official STRACKA documentation and connector review — November 14, 2026

Documentation-only follow-up to candidate `7a5266bd1a7bd0452397cdbfa64172d65b235b04`. No runtime code, configuration, transport, cache or service changed. No authenticated request, course retrieval, connector initialization, credit expenditure, console scraping or credentials used. Only public documentation and connector-root metadata were fetched. No Swagger/course payload archive was created.

## Official connector: documented, not connected here

The [terms, section 2](https://golfintelligence.com/terms-of-use/) expressly permit a person to connect their console Client ID and Active Token to the official `https://mcp.golfintelligence.com` connector in ChatGPT/Codex and receive a personal lookup result. This is a specific exception, not permission for arbitrary agent API extraction, bulk collection, training, RAG, embeddings or prompt caches.

Current Codex evidence: no Golf Intelligence tool exposed; provider-name/Stracka plugin searches produced no matching connector; local MCP configuration contains no matching Golf Intelligence server section. Public unauthenticated GET of the supplied connector root returned HTTP404. That is NOT an MCP handshake, account check, evidence that the service is down, or confirmation of a correct transport path. The existing subscription's connection/authorization cannot be verified without a supported owner-controlled secure setup. No credential was requested, read, printed or installed. No MCP path/auth method/tool names were guessed.

Minimum connector next step: owner makes the official connection available through a supported secure Codex connector flow using the provider's actual transport/auth instructions; metadata-only verification first, with no lookup. If that flow is unavailable, the existing app proxy path remains usable in principle; connector availability is not a dependency for the iPhone architecture. Never paste credentials into this chat or manually forward API credentials to another AI provider. No connection or lookup was attempted in this task.

## Public endpoints and credit pricing

Verified against [official docs](https://golfintelligence.com/docs/), [pricing](https://golfintelligence.com/api-pricing/) and public [Swagger 2.0 schema](https://api.golfintelligence.com/swagger/v1/swagger.json). Swagger UI HTML and JSON returned HTTP200 via unauthenticated documentation GET; the browsing renderer could not parse the UI. No operation below was executed.

| Operation | Published credits | Scope |
|---|---:|---|
| POST `/courses/searchCourseGroups` | 0 | Course identity/publicId discovery |
| GET `/courses/getCourseGroupScorecard` | 1 | Scoring, not GPS shapes |
| GET `/courses/getCourseGroupGPS` | 2 | GPS shapes, not scorecard |
| GET `/courses/getCourseGroupDetail` | 3 | Combined scorecard/GPS/metadata |
| GET `/greens/getSlopeImage` | 1 | Rendered green slope image |
| GET `/greens/getElevationImage` | 1 | Rendered green elevation image |
| `/courses/searchCourseGroupsByCountryRegion`, `/holeProfile/getHoleProfile`, `/holeProfile/getGeoHashElevation` | Unconfirmed / see console | Not added to pilot |

Public guide specifies client-credentials token exchange before bearer-authenticated operations; no exchange was made. Current account price/balance/debit remain unverified. Owner-reported97 credits is preserved as historical evidence. Single-dispatch local reservation is not a provider-enforced credit cap. No automatic retry is added, including where public troubleshooting text suggests retrying.

## Exact graphics fields and limits

Public schema definitions now independently corroborate Session4's field specification:

- `BLL.Courses.ScoringCourseGroupDto`: `courses`, `holes`, `gpsItems`, plus identity/facility/metadata. Tee-specific par/yardage must stay associated with the selected course and tee; published yardage is not a measured live range.
- `GPSItemDto`: `holeId`, `gpsType`, `gpsCoordinate`, `shapes` as nested arrays of `GPSCoordinateDto { latitude, longitude }`. Exact enums include `HoleBoundry`, `TeeboxTrace`, `FairwayTrace`, `GreenTrace`, `BunkerTrace`, `WaterTrace` and marker types. These can support geographic cartography and a simplified north-up Watch outline **only after** actual field membership, coordinate system, shape semantics/topology and permitted use are verified. No Otterkill coverage was checked.
- `FrontMarker`, `CenterMarker`, `BackMarker` exist as enum names. Their actual values, membership and semantics must be reviewed; their existence does not establish valid Otterkill green targets. Generic `greenGPSCoordinate`, tee and approach references are not substitutes. Current normalizers still report no derived green targets.
- **New documentary detail beyond the earlier limited excerpts:** group DTO includes `tileSets[]`, and `profileImage`/`coverImage`. `TileSetDto` provides `tileSetId`, `name`, `tileSetCode`, `tileSetTypeId`, `createdOn`; it provides no image URL/template, projection, geographic bounds or pixel/world transform. Do not construct a tile endpoint from a code. Profile/cover photos are not georeferenced course maps.
- Slope/elevation endpoints take `holeId`, `imageSizeType` (Portrait or Square) and return `RenderDetailDto`: `imageUrl`, dimensions, padding, holeId/number, par, yardage, renderedOn, renderProperties. Render properties include `trueNorth`, `heading`, `greenGPSCoordinate`, `meterToPixelScale`, `greenDepth`, `greenWidth`, `greenBorder` pixel points. This establishes rendered-green products with mapping-related metadata, **not whole-hole aerial/satellite photography**. Coordinate origin/transform semantics, actual availability and license/display limits still need review before overlays. Neither image endpoint is included in the proposed one-detail pilot.

No documented aerial/satellite delivery endpoint or Otterkill aerial entitlement was established. Accurate polygon cartography is the shortest supported visual improvement; photographic aerials need an expressly permitted georeferenced imagery source/delivery contract. Existing OSM fallback stays labeled and unchanged.

## Licensing delta; preserve stricter implementation

Current [terms](https://golfintelligence.com/terms-of-use/) describe per-course end-user caching up to one year and a short-lived server working copy for the same live request, with update/invalidation and subscription/termination duties. This corrects any implication that public terms categorically prohibit every device cache. It does **not** approve a cache in this candidate; existing no-store/transient-only restrictions remain.

Public Tester terms are personal-use limited; the existing written Development/internal authorization remains the project's documented basis for its approved testing scope. Do not infer public/multi-user/TestFlight distribution rights from the subscription or connector exception. No upgrade, new license inquiry or Ryan contact is initiated. Preserve attribution, proprietary notices and markers; no raw-data resale, bulk warehouse or print-ready derivative product. Nothing here is a legal approval of broader release.

## Shortest safe Otterkill phone/Watch demonstration

Reuse Session4 source `f8febefa778c8a859c90bd608e1e83d577f45f1b`: implementation675c8d9, final plan0fddc62, field spec2dbd1e4. Session3 already imported the exact three transient mobile modules with hashes, plus unmounted owner-session wrapper; no duplicate backend is needed.

1. Reconcile current balance/previous debit and confirm published3-credit price against account evidence. Complete any separately approved narrow legacy-artifact cleanup; none performed here.
2. Finish trusted native HTTPS `/course-once` mounting with existing Supabase owner and installation binding, original deadline, durable one-shot reservation/dispatch, no body capture/storage and an on-device human field review. Verify native ephemeral handling/background/logout/account/expiry clearing. Mock adapter tests do not close this gate.
3. Obtain separate approval for bounded token authentication and free Otterkill identity search. Verify course name/location/18-hole selection and exact publicId locally; do not reuse stale identity artifacts.
4. Obtain separate approval for one exact-publicId detail request, fresh grant and stated current3-credit price; no retries, optional image endpoints or speculative tile calls. Review returned fields on device, validate geometry, display only available features. Missing geometry remains unavailable.
5. Render validated phone geometry first. Real Watch outlines need a separately reviewed versioned transport/provenance/member/install/course/tee scope and original freshness deadline. Existing synthetic/OSM contract must not be relabeled STRACKA. Until then retain the approved placeholder/DEMO-only mini previews and active SoulWalk priority.
6. Authorize any necessary native build/install separately and conduct physical acceptance. A connector lookup, even if later authorized, does not install a native data source or validate Watch delivery.

Existing399/399 tests, TypeScript/lint, platform exports and Watch checks remain prior candidate evidence; not rerun for this documentation-only update. No new functional/live pass claimed.
