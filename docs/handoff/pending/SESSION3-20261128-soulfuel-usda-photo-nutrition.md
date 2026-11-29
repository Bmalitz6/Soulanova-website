# Session 3 — SoulFuel photo nutrition and diary persistence

Date: 2026-11-28

Mobile source commits: `6bc91f32f77b8ae962519f121fdfde4b87edd8a6`, `8e5b9166ea5ffe96a6e5d23cd015a85ed8611b6b`

## Physical finding and cause

- Owner-reported Build 68 photo analysis and consent succeeded. The reviewed chicken, cucumber, tomato, onion, and greens were added to Lunch, but each had no USDA record, null calories/macros, and a local “waiting to sync” status.
- The checked-in `soulfuel-meal-recognition` mobile contract accepts vision results with `nutrition.status: unavailable`; it intentionally preserves null nutrient values when the recognition endpoint returns no supported USDA provenance. The approved prior handoff says the recognition endpoint returns vision estimates, not USDA-grounded nutrition records.
- The existing authenticated `soulfuel-food-data` search path calls the USDA FoodData Central search and returns normalized USDA results. Before this correction the photo review screen offered that path for uncertain descriptions, but not for identified foods whose nutrition was unavailable. No USDA match was being attempted for those five identified rows.
- `incomplete` describes missing nutrition, while `waiting to sync` describes separate account-sync status. One does not prove the other failed.

## Mobile correction

- Added a per-identified-food USDA search to the existing photo review. Search candidates are not selected automatically. The member sees record name, FDC type, ID and available per-100 g values, then explicitly chooses a record.
- Only USDA FoodData Central records with numeric FDC IDs, supported non-branded types (Foundation, SR Legacy, Survey/FNDDS), and at least one valid nutrient are eligible. Open Food Facts, Branded records, malformed IDs and empty/unmapped nutrient records are rejected.
- The displayed AI food name/portion remain member-reviewable. Selecting a candidate records `member_selected_search` provenance. Name edits clear that association; portion edits rescale only USDA per-100 g values. Missing nutrients remain null. Final diary addition still requires the existing explicit confirmation.
- Photo meal confirmation now writes to the member-scoped local diary and verifies readback of IDs, food names, day/meal, portion, nutrient values and USDA provenance before navigating away or starting account sync. A failed readback keeps the review available and does not start sync.
- Existing saved, incomplete `AI photo estimate` entries now expose “Find USDA nutrition.” The member can match a saved row without reanalyzing/reuploading the photo. Applying a selected match preserves the existing diary ID, name, day, meal and portion, verifies the local readback, then attempts the existing idempotent member-scoped upsert; the item remains pending if that path is unavailable.
- Recognition, explicit photo consent, daily limit, authenticated USDA endpoint, account isolation, and existing SoulGolf code are unchanged. No photo was reanalyzed and no USDA/OpenAI request was made in this work.

## Validation

- `tests/soulfuelMealRecognition.test.mjs` and `tests/foodDiarySync.test.mjs`: **29/29 passed**.
- Coverage includes supported and rejected USDA candidates, no automatic selection, member-selected chicken match, updating an already-saved photo entry without changing its identity, portion-scaled nutrients with null preservation, member-scoped local readback, account RPC payload/readback projection, and failed local readback.
- `npx tsc --noEmit`: passed.
- `git diff --check`: passed.
- No archive or device installation was performed.

## Account-sync blocker

- Source `mobile-app/foodDiaryRemote.ts` fails closed unless all three conditions hold: Development build (`__DEV__`), the exact Development Supabase project URL, and `EXPO_PUBLIC_SOULFUEL_DIARY_SYNC_ENABLED=true`.
- This worktree contains no setting enabling that public flag. The only local `soulfuel_diary_list/upsert/delete` SQL is under `supabase/review/20261119_soulfuel_diary_sync_rpcs.sql`, explicitly marked review-only and not applied. Therefore tests verify the authenticated payload/normalization contract, not a live server write or server readback.
- Keep diary items locally saved with `syncStatus=pending` when the RPC path is not configured. Do not claim account sync. To close this gate, Session 4/owner must provide evidence that the authenticated Development diary RPCs are approved and installed, then enable the Development-only sync flag in a candidate. A physical authenticated readback will still be needed to report “account synced.”

## Handoff reconciliation

- Canonical master handoff was not edited because the shared-lock/receipt reconciliation belongs to the website checkout, where concurrent changes and the shared lock are active. This append-only pending update preserves the result for reconciliation under that procedure.
