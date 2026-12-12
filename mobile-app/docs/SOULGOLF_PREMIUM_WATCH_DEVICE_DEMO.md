# Premium SoulGolf + Watch Development demonstration

This is a local Development-only synthetic demonstration, independent of App Store submission and business-account changes. No TestFlight signing is needed. The current native device binary does not contain `sendGolfDemo`; a newly authorized native build/install is required to show this panel.

## Pinned input and scope

- Session4 runtime: `b5bfe358f422f0246a0694554f8631ac18d1a1c0`; snapshot seam: `4754dc9863149255cdbabe15a1c6358b294634c8`.
- Exact hashes and documented host adaptations: `soulgolf/canonical/SOURCE_MANIFEST.json`.
- Phone: premium fictional Course Explorer, explicit selected-hole/target callback, session-only Bag, existing verified Development-owner gate.
- Watch: read-only hole, nullable simulated target yards, connection/freshness indicators; no location acquisition or Health workout.
- Real course: BLOCKED until Session4 provides verified authorized unexpired delivery/retention/schema/imagery package. Do not relabel fictional vectors or simulated distances as STRACKA GPS. No new requests or credits.

## Separate owner authorization required

Authorize **Development Debug signing, building and installation of the committed integration candidate on the previously selected iPhone/Ultra3 pair**, using existing profiles/certificate and existing Metro8083. This does not authorize certificate/provisioning mutation, provider calls, GPS activation, service restarts, account changes, upload or Production.

Then follow the existing `SOULGOLF_FIRST_IPHONE_BETA.md`, with these safeguards:

1. Reconfirm immutable source/clean tracked state; ignored local owner config remains0600 and Development-bound. Never print its values. Recheck both devices/profile/certificate/HealthKit and pairing; stop if unverifiable.
2. Preserve existing8081/8082/8083/8093 listeners. Verify8083 serves this isolated candidate; no restart or second packager. Do not prebuild, regenerate native targets or run automatic provisioning.
3. Build `ios/mobileapp.xcworkspace`, scheme `mobileapp`, Debug for privately selected physical iPhone, separate derived-data directory. Existing companion is embedded. Use `RCT_NO_LAUNCH_PACKAGER=1`, `RCT_METRO_PORT=8083`; never reuse the earlier one-time `CI=1` server setting that disabled watch/reload. Do not log private device/config values.
4. Verify signed phone and embedded Watch artifacts against existing Development team/profiles/certificate and unchanged IDs; install without uninstall/data erasure. Install embedded Watch if needed, then open both unlocked devices. No Health workout should be started.
5. Verify source bundle through existing8083, normal owner sign-in and program ordering. Do not reset credentials or fabricate account identities.

## Physical acceptance (record actual observations)

- Phone: SoulGolf first, SoulWalk second; enter premium DEMO Explorer. All displayed geography/GPS are synthetic. No paid/geographic imagery inferred.
- Watch: open SoulWalkWatch → SoulGolf · DEMO. Before a target is selected, hole can appear but distance must say select target/unavailable, never fabricated zero.
- Phone: choose an explicit fictional hole and target. Confirm same hole and rounded yd on Watch; meters are converted once regardless of phone display unit. Genuine zero stays zero. Compare original source classification and time; no real-course accuracy claim.
- Select a different hole/tee/mode: prior distance clears before replacement. Missing/invalid/expired fixture data yields unavailable. Clock ticks, Fit/zoom or reopening a panel must not refresh measurement age.
- After30seconds without new explicit observation, Watch hides numeric distance. Live-fixture source freshness may clear earlier. When disconnected, status/unavailable must be honest; no cached-value-as-live claim.
- Phone Back/Bag/background/logout/account switch must clear the Watch or leave it unavailable after bounded TTL if clear cannot be delivered. Returning foreground alone cannot resurrect numeric data. Owner performs any sign-in directly; no credentials captured.
- Watch Back returns to existing SoulWalk controls; connection still reachable. Do not start/save a workout solely for this test. Existing GPS lease tests cover synthetic exclusion; no physical GPS acceptance claimed.

Each item is PASS/FAIL/NOT TESTED. Existing owner passes remain valid for the previous binary, but do not substitute them for this changed native panel. If a regression occurs, stop Golf testing and return to the accepted Development candidate using separately authorized reinstall; do not change Production.
