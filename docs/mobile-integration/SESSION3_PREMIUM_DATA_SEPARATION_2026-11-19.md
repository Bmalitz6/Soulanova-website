# Session 3 — Premium presentation separated from live course data

## Implemented

`CourseSelectionView` owns Near Me/Recent/Browse presentation and receives discovery metadata plus callbacks. It imports no provider, location implementation, native gateway or storage. `MemberCoursesScreen` retains auth-bound flow subscriptions and lifecycle handling and passes only selection state into the view. Offline test inputs exist only under tests; no fixtures are imported into the customer bundle.

The approved Clubhouse, hero, six feature cards and bottom navigation are unchanged from143a002. New Round/Courses still lead to the shared selector, course→Hole List→individual satellite view. Existing map code, original deadline, member/course binding and duplicate-request controls are unchanged. Recent remains truthfully empty without a recorded-round source, never populated from mere searches. Existing Browse supports US locations; no international coverage is claimed.

Selection adds existing authorized decorative fairway photography, compact ivory/gold cards, two-line forest serif course titles, restrained heading scaling and concise optional course information. List/header fixes bound course-title line height and typography to prevent the photographed clipping. Individual map titles/Back/Fit/zoom labels no longer grow into oversized blocks. All actual scorecard/target fields remain independent and unavailable values remain unavailable.

## Reference inventory

- `/Users/bob/Downloads/a_premium_golf_app_ui_screenshot_mobile_portrait.png` SHA256 `b89a6be5234ad4113040ee6d670db1b3fc4f8393dd0c2d8cf2916c0a84f010ad`
- `/Users/bob/Downloads/SoulGolf_Individual_Hole.png` SHA256 `21845e0f8a924804c9f81354801cf6aa0962b950b30dafdd652a70b613d2dd80`
- `/Users/bob/Downloads/a_premium_golf_gps_app_interface_in_warm_ivory_and.png` SHA256 `21845e0f8a924804c9f81354801cf6aa0962b950b30dafdd652a70b613d2dd80`

The latter two are individual-hole reference variants. Four distinct approved designs have NOT been established from the located files. Asked owner for Near Me/Recent/Browse reference filenames while continuing with the approved premium language. Physical screenshots9:40–9:41 were inspected as defect evidence, not design approvals. No reference raster/illustrative coordinates/yardages were copied into app data. All new decoration reuses approved fairway.webp.

## Offline validation

662/662 JS tests, TypeScript/full lint and iOS/Android exports PASS. Tests render actual source components with clearly named INTERNAL/OFFLINE fixture metadata at320/390/430widths and1x/2x font scales, verify no automatic GPS/search/request, truthful unavailable states, preserved Clubhouse bytes and unchanged gateway/parser/flow bytes. Existing receive→attach→HoleList→18selections→expiry/account/lifecycle tests remain. Native map imagery and physical layout acceptance require owner review; structural source tests are not physical screenshots.

## Session 5 coordination and Phase 2 status

Direct response: association3a365aa/declarationsa4a53ec and signed-v2 policy7c8754c preserve root uniqueIDs/explicit rootnumbers; tee rows join exact holeID, no9+9 synthesis. Current native1a915c6/parseraa9f remains Stony-only. cf462de is a documented dependency, NOT a completed multi-course implementation. Otterkill needs separately reviewed expectedPublicId allowlist, bounds/discovery/price and native/JS checks plus new binding.

FCB can only use actual FrontMarker/CenterMarker/BackMarker exact-hole records. A green reference is not center/pin. Traces do not establish hazard near/far/carry semantics; those fields remain unavailable. Live fixes remain15s/nonmock/accuracy20m/range2km. Original acquisition/display/license/profile expiry remains unchanged; no renewal on hole/tee changes and no Watch polygon transport. No licensed payload remains/reused. No new API requests/grants/spending.

## Live activation gate

Owner proposed at most6 future credits, not activated: Stony one combined request<=3 only after UI and receiver review; Otterkill one<=3 only after successful Stony acceptance and completed reviewed Otterkill contract. No retries. Explicit activation approval still required. No installation/Production change from this JavaScript-only update. Exact four-reference match, actual full-data visual approval and36-hole physical acceptance remain OPEN.
