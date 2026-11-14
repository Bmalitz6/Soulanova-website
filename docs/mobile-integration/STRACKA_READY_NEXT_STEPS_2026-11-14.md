# Session 3: minimum STRACKA integration path

Baseline: premium unified candidate 2f1b1cfef030b6bb7ccca3bd26bd7d94fe9ba596. No live request, grant, credential inspection, cleanup, installation or service change performed.

## Reused committed implementation

Session 4 source `integration/stracka-course-explorer`, exact commit `f8febefa778c8a859c90bd608e1e83d577f45f1b`. Existing records: `docs/course-explorer/real-device-readiness/FINAL-LIVE-TEST-PLAN.md` (0fddc62), `DATA-AND-IMAGERY-SPEC.md` (2dbd1e4), `INTEGRATION-MANIFEST.json`; proxy/client implementation 675c8d9. These remain authoritative; no new licensing inquiry is needed.

Three missing mobile modules were imported byte-for-byte with hashes in STRACKA_TRANSIENT_IMPORT_2026-11-14.json. They reuse the existing strict group/selection parsers. The new `transientOwnerSession.ts` is an UNMOUNTED host preparation adapter with injected authenticated delivery, member re-verification, Development/owner/installation/foreground checks, original approval deadline and terminal clearing. It creates no fetch, credentials, storage, native GPS or Watch messages. Synthetic tests are not real authentication, native cache or TLS verification.

The existing Session 4 `developer/golf-intelligence/transient-course-proxy.mjs` is a default-closed factory, not an installed route. No backend files are imported into the app. HTTP bridge 8095 and its disabled `/course` route are not the approved native HTTPS `/course-once` transport. No new proxy URL or provider activation was configured here. Existing Development member gating remains unchanged; no secret values were accessed.

## What can support visuals

| Source | Supported meaning | Not established |
|---|---|---|
| `courses[]`, tees and tee holes | Reviewed course/tee membership, hole identity, published par and yardage with declared units | Live measured GPS range |
| tee/approach/greenGPSCoordinate | Provider reference points, after CRS/field review | Front/center/back green targets or surveyed geometry |
| `gpsItems` holeId, gpsType, gpsCoordinate, shapes[][] | Potential hole boundaries, fairway/green/bunker/water/tee outlines after exact enum, membership, CRS, units and topology review | Actual Otterkill coverage or safe geometry from field names alone |
| Existing Otterkill OSM | Labeled interim map, unchanged | Surveyed STRACKA shapes or aerial photography |
| Existing CC0 fictional fixture | DEMO mini-hole preview, exact projected rings, north-up/uniform scale | Real course or measured yardage |

The documented schema establishes no aerial/satellite tile URL, georeferencing or imagery entitlement. Realistic aerial presentation needs a permitted georeferenced raster/tile source, coverage and mobile/Watch display rights. Do not substitute decorative clubhouse photography for geographic imagery. No purchase or provider request is proposed by this implementation.

## Remaining gates, in order

1. Owner verifies current request pricing, balance and earlier reserved-attempt billing in the provider console. 97 credits is owner-reported, not independently rechecked. Expected three credits is a planning allowance, not an enforced provider billing cap. Existing one-shot ledger controls attempts, not the provider's actual debit.
2. Obtain narrowly scoped cleanup approval where still required. Session 4 recorded an empty `~/Library/Application Support/SoulGolf Build10/working-cache/` and legacy `otterkill-identity.json`. Recheck metadata before any authorized empty-directory removal or identity-file unlink without opening it. Preserve credentials, policies and all ledgers. Do not run the older broader recursive cleanup script. No cleanup occurred here.
3. Implement/verify authenticated native HTTPS delivery with existing Supabase owner identity, exact installation binding and separate short-lived single-course grant. Proxy must durably reserve/mark dispatch before outbound request, with bounded bytes, no body parsing/storage/logging and no automatic retry. Native ephemeral non-recording transport and an owner-local field-review screen are still missing. Injected mock transport does not satisfy these gates.
4. Independently authorize the precise authentication/search test. Select Otterkill Golf & Country Club / Country Club in Campbell Hall, NY from returned identity fields; do not infer a publicId from an old artifact. Search/auth must be confirmed non-credit-consuming first.
5. Separately authorize one exact publicId course-detail request with a fresh grant, reviewed price and deadline. No automatic retries, extra tees via new downloads or additional endpoints. On-device local field review, then strict normalization and same-response course/tee selection only. Preserve original expiry, clear raw and normalized/UI references on background, exit, logout, account/install/source change and expiry.
6. Before execution, prove no server/CDN/database/device disk, analytics, crash/replay capture or background retention. JS RAM clearing does not prove zeroed native buffers or screenshots. No general 30-day cache entitlement is assumed.
7. First establish phone course data and geometry availability. Real Watch data requires a separately reviewed versioned primitive/geometry transport, permitted display, course/tee/member/install identity, original observation/expiry and bounded current reachable delivery. No background queue/context/userInfo/files. Current synthetic/OSM wire contract is unchanged and cannot carry real geometry. Do not activate STRACKA by relabeling an existing synthetic payload.

## Current decision

**Prepared, not live-ready.** Reused mobile parser/client import and synthetic lifecycle validation are complete. Actual HTTPS/native lifetime/installation binding/local review and narrowly scoped approvals above block a paid course-detail test. No need to repurchase a subscription, recontact Ryan or redo the established authorization review. Written Development permission is accepted; separate execution/spending approvals are still required.
