# Session3 — Otterkill1–3 actual-app rendering candidate

## Preserved baseline / scope

Same isolated worktree, new source branch `codex/session3-premium-hole-renderer-2026-11-19` starts from actual8086 delivery20006ba. No extra worktree/Metro environment. Original `codex/session3-premium-map-renderer-2026-11-18` retains cloud Bagc5f4567/1a15a26 and documentation3448ca8; no completed work deleted. Only review SQL/activation documentation carried forward, no inactive cloud UI replacing the current Bag.

Owner-approved references read directly: Downloads/a_premium_golf_app_ui_screenshot_mobile_portrait.png (b89a6be5234ad4113040ee6d670db1b3fc4f8393dd0c2d8cf2916c0a84f010ad) and SoulGolf_Individual_Hole.png (21845e0f8a924804c9f81354801cf6aa0962b950b30dafdd652a70b613d2dd80). Reference pixels/numbers/shapes NOT copied into app data.

## Implemented within actual app

- Pure `holeViewport` uses every source playing-path point, including bends, to derive oriented Mercator bounds, center, heading and zoom. Asymmetric control padding preserves complete path. Horizontal thumbnails follow path start-left/end-right; expanded Google view path start-bottom/end-top. Existing source topology/coordinates unchanged; no invented curve or surveyed endpoint roles.
- Holes1–3 use new independent SVG vector thumbnails from existing owner-export path + actual contextual mapped shapes. Closed finite nondegenerate noncrossing rings and contained nonintersecting interiors are required before filling. Original holes/multiple rings preserved; unknown/unusable context omitted. Color/gradients are cartographic styling, not photography or fabricated terrain. Neighboring/contextual features remain unassigned, NOT asserted to belong to selected hole. Attribution visible. No old decorative raster-map reintroduced.
- Expanded maps remain official native Google satellite. Source path1–3 has a subtle gold highlight. No source surfaces filled over imagery or OSM points promoted to GPS targets.4–18 existing framing/thumbnails preserved pending owner review of1–3.
- Existing source-bound STRACKA marker callouts are smaller forest/ivory/gold cards, positioned from native SDK pixel projection with thin leaders/collision placement and reserved bottom attribution area. Verified supplied targets only. Pin/hazard/carry/FCB fields are never manufactured from traces. OSM-only views cannot show fabricated green labels/distances. Marker data/expiry unchanged.
- Smaller expanded masthead and wider two-line Back to Hole List control improve map area/readability. Clubhouse, six tiles, course selection appearance, TeeTimes, Bag, bottom tabs, shared location ownership and Watch contracts preserved.

## Nearby performance / distinct course thumbnails

Existing recovery6ef14ac/75bb935/b98a1f4 retained: known local records accessible before GPS/provider work,4second public-search limit,30second failure circuit, recent public records max30min/member RAM, separate GPS/provider/React timings and no duplicate request/retrieval. Recent native discovery fix threshold now matches existing1000m acceptance bound rather than discarding an otherwise acceptable fix at250m; live on-course GPS accuracy requirements unchanged. Visible course thumbnails load separately/max3maps; satellite used only with sourced course location; fallback varies authorized photo and crop with visible Scenic artwork classification. No generic art claimed to depict actual course; no new photo rights/API acquired.

Target2–5s for healthy GPS/provider is not yet measured physically. Provider-origin500/522 itself remains outside app control; directory is labeled local/not radius-matched, not substituted as live nationwide results.

## V3 receiver / Watch coordination

Native/data source6f270a8 and parser1a62fe24684c66844fdc0b3e606699e0e804d7afae6b82294537df4360984ef5 unchanged, shared Session5 source44b71f8. Session5 independently added27bf96a six offline tests: BOTH IDs, complete18 HoleList/expanded views from one compressed response, tee change, start/29:59/original30minute deadline/read-only renewal, background/member/revocation/temporaryinactive. New renderer compatibility rerun requested; no live request implied.

For reviewed V3 in-place Development installation: preserve team/bundle IDs/entitlements/Watch companion/app data, existing SecureEnclave key/member/installScope/CA/cert/profile, Metro8086. No CSR/enrollment repetition. Record ACTUAL full native InfoPlist build marker and parser hash; future separately authorized policies bind that marker. No policy/grant/provider activation during installation. Physical phone connection is required; phone currently disconnected and no live8086app debugger target. Ultra3 directly connected. Do not claim installation or real Watch hole transfer from build/test output. Existing Watch owner launch/SoulWalk PASS remains scoped historical evidence.

## Validation / physical review status

697/697 appJS PASS, TypeScript/full lint0warnings PASS, iOS/Androidexports PASS. Five new tests: fullrealpath1–3 orientation/bounds; dogleg+padding; polygon holes/topology rejection; distinct actualpath vector views; callout collisions/attribution/target immutability. Existing Clubhouse/source/18hole/ownership/expiry tests retained. No provider or paid imagery request, tile extraction/cache, SQL application, signing change, service restart or Production action.

Actual application screenshots requested: HoleList + expanded1/2/3 through normal owner-authenticated UI. These are NOT yet captured because physical iPhone is disconnected; owner asked to connect/unlock. No standalone gallery, source-to-HTML screenshot, illustrative mockup or fictional course substitutes for these captures. Owner visual acceptance remains OPEN; do not extend new map presentation to4–18 until approved.

## Separate Bag activation requirements

Prepared migration `supabase/review/20261119_soulgolf_member_bag.sql`, SHA574a82681d6ce742e10fb35d11bedde46008ab36d7121d2eeccb9a143ae93dd9. Explicit owner approval for Development-only transactional creation of1table/owner RLS/3functions (2publicRPCs), no membership changes; Session4 verifies target/schema/definer owner and absence/conflicts before application, then actual paid/unpaid/anonymous/A-B/direct-table/CAS tests. Only after verified backend merge held cloud adapter and perform save/readback/reopen/second-device acceptance. No new enrollment, paid resource, Production or STRACKA request needed. This gate does not block current renderer delivery.
