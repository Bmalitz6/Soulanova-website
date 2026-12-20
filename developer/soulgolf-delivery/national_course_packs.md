# SoulGolf V2 national course delivery

The first integration uses the combined views in the national SQLite database in read-only mode. The request is bound to one exact OpenGolf directory layout ID. The development package contains all numbered playing routes, matched green polygons, calculated back/center/front targets, source metadata and any complete independently reviewed club tee set. The initial eligibility check requires a confirmed nine- or eighteen-hole physical sequence, full mapped geometry and all green targets. Incomplete or conflicting layouts can keep using the existing course-provider flow.

The database remains on the server side. The phone downloads an individual package, validates its source and exact selected layout, and keeps a small versioned cache of independent map and club facts. A locally started round retains its package revision. The native Watch path prepares the full round's map descriptors, including each hole's green targets, before its first scorecard transfer. During play, the existing Watch location and score storage paths handle current distances, scoring and hole advancement.

The independent Palmetto card is available for the pilot. Otterkill needs a complete club card. The retained PineHills club card differs from the reviewed provider card and is held for comparison. The existing scorecard lookup can supply those courses while their independent card evidence is reconciled. The private GolfCore cache is outside the downloadable geometry package. Future authenticated member scorecard display must observe its license and attribution requirements.

## Local development

From the repository root, run the read-only service using the merged database.

```bash
python3 -B developer/soulgolf-delivery/national_course_packs.py \
  --database "$HOME/Downloads/SoulGolf_Database/SoulGolf_National.sqlite3" \
  --serve --port 8765
```

The service binds to loopback. `GET /v2/course-packs/{publicCourseId}` returns a complete, versioned independent package or a 404. Set the following public, simulator-only environment values for the V2 development bundle.

```bash
EXPO_PUBLIC_SOULGOLF_NATIONAL_MODE=local-test
EXPO_PUBLIC_SOULGOLF_NATIONAL_ORIGIN=http://127.0.0.1:8765
```

The ordinary member course screen uses the package in the explicitly enabled local preview, bundled or hosted V2 mode, inside its existing member/session checks. `mobile-app/tools/nationalCoursePreview.tsx` is an isolated simulator entry with the three pilot course selectors for visual validation.

## Internal TestFlight snapshot

For an internal-only device build, export a consistent read-only snapshot of eligible layouts into the ignored `mobile-app/.expo/national-testflight/` directory. The export compresses each exact independent course package separately. The app decodes only the selected course, so the map and yardages remain available without a connection to the Mac.

```bash
python3 -B developer/soulgolf-delivery/national_course_packs.py \
  --database "$HOME/Downloads/SoulGolf_Database/SoulGolf_National.sqlite3" \
  --snapshot mobile-app/.expo/national-testflight/nationalCourseSnapshot.json
```

The same ignored directory holds the locally verified `v2RouteCatalog.json` for route-only coverage. Keep both generated files private. The tracked JSON files are empty source stubs. The internal V2 bundle selects the private inputs through Metro only when `EXPO_PUBLIC_SOULGOLF_NATIONAL_MODE=bundled-test` and `EXPO_PUBLIC_SOULANOVA_CHANNEL=v2-internal-testflight`. Its existing member checks still apply, and courses without a complete independent card use the established member scorecard lookup. Configure the existing production client connection for this internal-only artifact. The store export must use `testFlightInternalTestingOnly=true`.

Validate every bundled course and the local route catalogue before signing.

```bash
cd mobile-app
SOULGOLF_TEST_BUNDLED_SNAPSHOT="$PWD/.expo/national-testflight/nationalCourseSnapshot.json" \
SOULGOLF_TEST_ROUTE_CATALOG="$PWD/.expo/national-testflight/v2RouteCatalog.json" \
node --test --test-force-exit tests/soulgolfNationalCoursePack.test.mjs tests/soulgolfHoleFlyover.test.mjs
```

## Continuously published V2 catalogue

The isolated `soulgolf-national-v2` Edge Function runs on the existing Development Supabase project. Its private PostgreSQL schema stores immutable independent course revisions and one atomic current publication. The endpoint checks the existing Production account and active All Access entitlement using the same read-only member-access helper as the phone's current course lookups. Only the selected course is returned to a member. The publisher credential can stage packages, read publication status and commit a new catalogue revision. Direct access to the catalogue tables and RPCs is restricted to the server service role.

`publish_national_course_packs.py` reads one consistent transaction from the national database on the Mac, compares course revisions to the published catalogue, and validates changed packages with the existing app and Watch payload code. It stages only changed rows. An atomic publication verifies every referenced revision exists before switching the catalogue. Exact previous revisions remain retrievable for rounds already started on an eligible course. A failed batch leaves the active publication intact. The automatic publisher uses a local lock and scoped credential, with one private status file for monitoring.

The internal iPhone build enables hosted delivery with `EXPO_PUBLIC_SOULGOLF_NATIONAL_MODE=hosted-test`, `EXPO_PUBLIC_SOULANOVA_CHANNEL=v2-internal-testflight` and `EXPO_PUBLIC_SOULGOLF_NATIONAL_ORIGIN=https://rhkaerduobytsmezllpe.supabase.co`. Its private bundled snapshot is an offline fallback. A newly selected course retrieves its current publication. Saved rounds continue to carry an exact map revision and send all selected round maps to the Watch before play. The existing normal course lookup supplies courses and scorecards with unavailable or incomplete independent data.

An externally eligible TestFlight build uses the same hosted endpoint and member checks with `EXPO_PUBLIC_SOULANOVA_CHANNEL=v2-external-testflight`. Metro resolves the tracked empty data stubs for this channel. Individual course packages are loaded from the authenticated catalogue and can be cached for offline play. The generated national snapshot and route catalogue stay in the internal-only distribution. Use the App Store Connect export with `testFlightInternalTestingOnly=false` for the external beta and add it through TestFlight groups. This does not select that build for the App Store version submission.

The migration in `supabase/review/20261218223000_soulgolf_v2_national_delivery.sql` and the named Edge Function apply exclusively to the Development project. Production app and database settings retain their existing routes. A local five-minute scheduled task runs the pinned publisher in the authorized Codex environment while the Mac is available. Published course packages remain hosted while the Mac sleeps or the importer is paused.

From `mobile-app`, the integration tests run with a synthetic package by default. Point the tests at the actual local national database to verify the 54 pilot routes and Watch map descriptors.

```bash
SOULGOLF_TEST_NATIONAL_DB="$HOME/Downloads/SoulGolf_Database/SoulGolf_National.sqlite3" \
  node --test --test-force-exit tests/soulgolfNationalCoursePack.test.mjs
```
