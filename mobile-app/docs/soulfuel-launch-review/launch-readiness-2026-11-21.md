# Session 1 — SoulFuel premium content and December 21 launch review

**Review date:** 2026-11-21  
**Session 1 branch:** `codex/session1-soulfuel-premium-2026-11-19`  
**Worktree:** `/Users/bob/Documents/Soulanova/Soulanova-SoulFuel-Premium-Mobile-2026-11-19`  
**Source HEAD before this documentation:** `eb3e53dc90ef53904a82a2567bc61cf96321de35`  
**Production:** unchanged. No provider calls, database writes, deployment, or build/install were performed.

## Recipe rights and provenance finding

The recovered catalog contains **75 recipes** (23 breakfast, 22 lunch, 21 dinner, 9 snacks) plus **3 inline featured recipes**. A per-record ledger is at [`recipe-rights-provenance-2026-11-21.csv`](./recipe-rights-provenance-2026-11-21.csv). It records stable record hashes, source evidence, rights evidence, status, and item-specific flags.

The exact `recipes.json` in the isolated app is byte-identical to the owner's recovered Desktop library: SHA-256 `5264577f659b24672e9a1e042c9739248c8c6db6427673e065796e30e4a1808e`. The recovered bundle README says introductions were rewritten, while ingredients and directions were preserved from uploaded Pages documents (with specified cleanup/reorganization). It expressly says publisher-sourced recipes need permission review before public posting. Local metadata supplies the category Pages filename, but not item-level publisher URLs, author/rightsholder, license, or permission. This proves recovery/provenance to the supplied documents, not commercial publication rights.

**Disposition:** 0 records have sufficient rights evidence in the reviewed bundle for a commercial-publication clearance. Keep all 75 recovered records withheld from public/member release until either (a) documented rights cover the exact content and commercial in-app distribution, or (b) an independently authored replacement text has been source-checked and rights-reviewed. Do not rewrite automatically: owner-approved development content remains preserved. The `lunch-11` title names Giada De Laurentiis and has no license record; it remains withheld pending explicit source/permission review. The three inline featured records have no separately recorded author, source, approval, or license; keep them withheld pending an owner authorship/rights attestation or other evidence.

This is a provenance triage, not a legal conclusion that every ingredient list or short method is protected. The U.S. Copyright Office says a mere ingredient list/simple directions are not copyrightable, while substantial explanatory expression or a recipe compilation may be protected. Soulanova's bundle documents reproduced directions and a collection, and lacks the evidence needed to conclude the exact commercial reuse is cleared. See [Circular 33](https://www.copyright.gov/circs/circ33.pdf) and the [Copyright Office FAQ](https://www.copyright.gov/help/faq/faq-protect.html). Obtain legal review where needed; neither recipe development approval nor possession of the Pages files establishes a license.

No recipe text, nutrition value, original, or approved design was modified in this review.

## Nutrition source flags and safe treatment

The original `recipe_content_review.csv` contains exactly two flagged nutrition records:

1. **Breakfast 20 — Really Green Smoothie:** source panel count is zero. Preserve the recipe; display no nutrition values and do not estimate them. The mobile catalog mapper does not copy nutrition panels to the member recipe model.
2. **Lunch 20 — The Only High-Protein Veggie Sandwich Formula You Need:** its panel was provisionally assigned based on a “1 sandwich” serving although it appears after Veggie Wraps in the source Pages file. Preserve the source file and its note; do not publish or attach that panel until the source placement is verified. The mobile catalog mapper excludes nutrition panels, so it is not presented to members.

These two flags are resolved **for current mobile presentation by omission**, not by changing the source values. Content/provenance release remains gated above. Manual Food Diary values stay user-supplied or provider-sourced with provenance; no DRI-generated values are introduced.

## DRI and nutrition-safety boundary

The DRI module remains outside the member UI and its release gate is still hard-OFF: `enabled: false`, `commercialRightsCleared: false`, `nutritionSafetyReviewApproved: false`. Manual member-entered goals remain available independently. The DRI engine's existing conservative exclusions and validation are internal code checks, not clinical approval. No automated DRI recommendation is required for this launch candidate, and none is enabled.

USDA/NAL currently states that DRI data are copyrighted and National Academies permission is needed for non-personal use ([FNIC guidance](https://www.nal.usda.gov/programs/fnic)). Written commercial rights and a qualified nutrition/safety review remain separate gates for any future DRI release.

## Current feature manifest

| Feature | Isolated mobile candidate | Current boundary |
|---|---|---|
| Premium dashboard/navigation | Implemented; forest-green, ivory, gold | Needs unified Session 3 host integration and owner acceptance |
| Food Diary | Meal/day navigation, manual and provider entry, portions, edit/delete/copy, source-aware totals, member-local recovery | Supabase RPC client exists; Development schema/RLS activation and two-account/cloud restart acceptance are not evidenced here; local history is not silently migrated |
| Food search/barcode | Client/server source for USDA FoodData Central and Open Food Facts, with manual fallback | Live Edge Function, Development credentials, shared limiter, exact barcode acceptance, and policy checks remain to be verified |
| Recipes | 75 recovered + 3 featured, search/categories/details, save recipe | All records preserved; commercial rights are unverified and must remain withheld from release pending evidence |
| Favorites/saved meals/saved recipes | Implemented with member-keyed local storage | Device-local only; no shared cross-device persistence contract |
| Nutrition goals | Six optional member-entered targets, local member scope, calorie/macro arithmetic validation | No server-backed current-goal/history contract confirmed |
| FoodScore | Existing methodology/missing-data treatment preserved | Provider/backend readiness and release activation are not confirmed; do not label as an official rating |
| Scan My Meal | Historical 2026-11-21 baseline: local camera preview and synthetic fixture. Later Session 3 Build 69 record confirms physical UI availability, but not a successful model response. | The owner recalls a successful physical test, but the retained Build 69 records do not identify a successful response. Three Development requests returned HTTP 400 before Redis reservation/OpenAI. Build 69 UI was physically shown; later Build 70 was installed, but the iPhone recognition flow was not physically exercised in that receipt. Latest-source recognition acceptance remains unverified. Do not repeat an earlier test solely to reconcile missing records. |
| Automated DRI | Internal engine only | Hard OFF; commercial permission and safety review not cleared |
| Membership access | `App.tsx` passes the authenticated Supabase `session.user.id` as `memberId`; screen local state is keyed to it and Auth-backed diary RPC code derives identity from session | SoulFuel screen contains no paid-entitlement authorization; Session 3/4 must verify the host applies the authoritative server-verified all-access entitlement gate |
| Website | In-branch `app/soulfuel/` is a narrower authenticated manual diary and separate barcode page | It is not the approved premium workflow; do not represent the website as feature-parity or alter the canonical website checkout in this task |

**Nutrition data source notes:** FoodData Central is CC0/public domain with source attribution requested ([API guide](https://fdc.nal.usda.gov/api-guide/)). Open Food Facts uses ODbL for its database and CC BY-SA terms for product images; keep attribution and share-alike obligations in view and do not assume blended database redistribution is cleared. Provider connectivity and limiter remain operational gates.

## Website integration handoff (no website worktree changes)

Session 1's current web files (`app/soulfuel/index.html`, `soulfuel.js`, `soulfuel.css`, plus `app/soulfuel/scan/`) implement a smaller manual diary/barcode path. They do not mount the premium mobile workflow and the barcode page currently calls Open Food Facts from the browser. Do not copy that direct-provider pattern into premium search.

For the website candidate, preserve the approved visual language and implement responsive equivalents of the mobile sections: Dashboard, Food Diary, Food Search, Recipes/Saved Recipes, Favorites/Saved Meals, Goals, FoodScore methodology/result, and feature-gated Scan My Meal. Reuse the same data normalization and validation modules where portable; route USDA/OFF through the authenticated server function, preserve attribution and null/missing nutrient semantics, and keep photo recognition off. Use the existing Supabase member session; never accept a caller-selected member UUID as authority. The website host must enforce the same server-verified all-access entitlement before mounting premium routes. Preserve local existing diary rows and require an explicit migration choice; do not silently import them.

Acceptance for website integration: responsive signed-in preview; sign-in/account switch/logout cleanup; member entitlement allow/deny; diary add/edit/delete/portion totals across reload; explicit treatment of legacy local-only records; food search attribution, unknown/barcode/network failure distinction; recipe rights gate; saved items and goals persistence; FoodScore missing-data explanation; no photo upload; two-account isolation; no direct Production endpoints in Development preview.

## Session 3 and Session 4 contracts

**Session 3:** source candidate handoff is `85a97dad1a90490147010a0982d09cdd652f5641` (with the preceding premium base and current branch docs). It can mount the existing `SoulFuelScreen` from the host, passing `session?.user.id` only as UI/local-scope context, keying/unmounting on account changes, and preserving Auth lifecycle. The screen does not authorize paid access. Session 3 should apply the authoritative host entitlement check before opening it, reconcile the source change with its current unified candidate, and run host regression plus physical iPhone acceptance. Do not change its active worktree from Session 1.

**Session 4:** no accepted cloud contract is recorded for SoulFuel goals or saved-item persistence. Confirm (a) `nutrition_entries` schema, RLS/grants and the existing reviewed diary RPC; (b) server-derived `auth.uid()` ownership and no client-authoritative owner ID; (c) idempotent add/edit/delete/read semantics, tombstones/retry/offline handling, preservation of device-only history and account-switch/logout behavior; (d) versioned nutrition-goal current value plus append-only history, authenticated read/write, and atomic account isolation; and (e) whether favorites, saved meals and saved recipes are in Release 1 or explicitly local-only. No schema or remote records were changed.

## December 21 acceptance checklist

- [ ] Session 3 integrates premium screen into unified app without regressions to other programs, SoulGolf, SoulWalk or Watch.
- [ ] Host enforces active server-verified all-access membership for website/iOS/Android; expired, absent and invalid entitlements fail closed.
- [ ] Two test members cannot read or modify each other's diary, goals or saved data; account switch and logout clear in-memory state.
- [ ] Diary add/search/manual entry, portion edit, delete, date navigation, daily totals, retry/reconnect and reload recovery pass on two accounts.
- [ ] Existing local diary entries are preserved; any migration is explicit, reviewed and auditable.
- [ ] Session 4 validates Development RLS/RPC and goal-history contract before activation; no Production writes.
- [ ] Live FDC/OFF search only after Development function, key handling, shared rate limiter, usage policy and attribution are verified; unknown/failed/missing-field cases retain nulls and manual entry.
- [ ] FoodScore source/methodology and missing-data treatment are accepted; scan and score activation are explicit, not implied by UI presence.
- [ ] Scan My Meal remains disabled unless provider rights/privacy/retention/cost controls, benchmark and owner activation are approved.
- [ ] Recipe rights are evidenced for each released record or the final independent rewrite set is reviewed; 78 ledger rows reconciled.
- [ ] The two source nutrition flags stay omitted until verified; no fabricated nutrition appears.
- [ ] DRI recommendations remain OFF; manual goals are clearly member-entered.
- [ ] Responsive website premium flow and physical iPhone acceptance pass; no claim based only on local unit tests.
- [ ] Production deployment receives separate owner approval.

## Evidence and remaining gates

Last recorded application tests for the Session 1 source: 44/44 focused SoulFuel/recipe/FoodScore/diary/DRI tests, `npx tsc --noEmit`, `npx expo lint .`, and `git diff --check` passed at `85a97da`/handoff `eb3e53d`. This documentation-only review did not rerun application tests. It adds an independently reproduced catalog count and hash inventory; the recovered JSON matched the owner Desktop JSON byte-for-byte. No tests here establish rights, cloud isolation, live provider behavior, website parity, entitlement enforcement, or device acceptance.

**Launch readiness: NO-GO for a claim of end-to-end premium SoulFuel launch-ready today.** The premium mobile source is locally implemented but not accepted in the unified host; rights clearance is missing for all 75 recovered records and source/authorship evidence for all 3 featured records; Session 4 cloud contracts and active schema/RLS are unconfirmed; website premium parity and host entitlement enforcement are unverified; provider activation and two-account/device acceptance remain open. DRI is deliberately OFF and is not a manual-tracking launch dependency.

**Next actions:** owner/legal resolve recipe rights or approve an independent rewrite plan; Session 3 reviews/integrates `85a97da` and validates host entitlement/device behavior; Session 4 supplies the stated Development diary/goals/saved-items contracts and verifies service configuration; Session 1 then updates only this isolated handoff and tests against accepted contracts. Do not deploy or enable providers without separate authorization.

## Addendum — owner clarification and narrower recipe-content triage (2026-11-21)

The first rights ledger used a blanket conservative “withhold” label. That label is **superseded for content triage** by the itemized assessment below. No content has been published, rewritten, or replaced as part of this review. The previous status is retained in the ledger's `prior_publication_decision` column and in Git history.

### Review evidence

- The recovered `recipes.json` still has the same SHA-256 as the source Desktop JSON: `5264577f659b24672e9a1e042c9739248c8c6db6427673e065796e30e4a1808e`. The four original Pages files remain unchanged; their exact hashes are recorded in the initial review/handoff.
- Every one of the 75 recovered records has both `original_intro` and `intro`; all 75 final introductions differ from the stored originals. A normalized character-sequence comparison found no unchanged pair (maximum similarity 0.526; median 0.302). This supports the recorded editorial rewrite history, but is not a legal clearance or a substitute for an editor's reading.
- The source bundle README says introductions were rewritten in Soulanova's voice while ingredients/directions were preserved from the supplied Pages files. We reviewed the full directions stored in `recipes.json` for procedural versus editorial language. They are predominantly quantities, temperatures, timings, assembly, doneness and storage instructions. We found one clearly non-procedural publisher-style passage (below); no other obvious publisher editorial/copy block was identified in the JSON directions.
- The Pages documents are modern binary IWA bundles. This environment has no Pages application, and `textutil` cannot export these files. Therefore an exact paragraph-by-paragraph comparison of every direction against the binary source documents could not be completed. This is recorded as a source-verification limitation; it is not a reason to classify all recipes as unusable. The source README and hashes were reviewed, and the completed JSON directions were reviewed.

### Updated counts

- **76 of 78 records are ready for owner content review** without a bulk rewrite: the ordinary procedural directions across the 75 recovered records, except one targeted editorial residue, plus the 3 short inline featured recipes. “Ready for owner review” does not mean cleared for publication.
- **2 records need targeted content attention before owner approval:** (1) Breakfast 03, remove/replace only the copied publisher-style “Recipe Updates” note after owner approval; keep its ingredients, measurements and cooking method, including the muffin-pan nonstick guidance. (2) Snack 07, substantiate the “Anti-Inflammatory Snack” health-related title or obtain approval for a neutral title; keep the recipe method intact.
- **Additional publication/source gates (not counted as rewrites):** Lunch 11 includes a named Giada De Laurentiis byline and dietitian review in metadata; verify the originating source, credit and commercial permission before release. The 3 featured records are authored inline in the local catalog, but owner authorship/rights confirmation is still needed before commercial publication.
- **Two nutrition QA records remain safely contained:** Breakfast 20 has no supplied nutrition panel; leave nutrition blank. Lunch 20 has a provisionally associated panel; do not attach/display it until its source placement is confirmed. Neither requires replacing the recipe text. Mobile recipe mapping omits nutrition panels.

The U.S. Copyright Office distinguishes functional procedures/methods from sufficiently original expression, and says simple recipes may consist of uncopyrightable ingredients and directions while creative explanations or compilation selection/arrangement may receive protection ([Circular 33](https://www.copyright.gov/circs/circ33.pdf)). This is a focused content triage, not legal advice or proof that a publisher grants commercial rights. Before public release, resolve the exact source/rightsholder and any compilation or permission issue for the specific records to be released. Do not automatically rewrite the other recipes.

### No implementation or data changes

Only this review document and the provenance ledger were updated. `recipes.json`, the premium screen, nutrition numbers, ingredients, measurements, preparation methods, design and original source files remain unchanged. No DRI recommendations were enabled; manual goals remain separate. No Production, website, Session 3/4 worktree, database or provider service was changed.

**Validation:** 78 unique ledger records; 76 `READY FOR OWNER CONTENT REVIEW`, 2 `NEEDS TARGETED ATTENTION`; catalog hash unchanged; `git diff --check` PASS. Application tests were not rerun because only documentation/ledger files changed.

**Next steps:** owner reviews the 76 review-ready recipes; owner decides on the two narrowly identified items; rights/attribution review resolves Lunch 11 and confirms the 3 inline featured texts; Session 3/4 complete their independent host, entitlement and cloud contracts. Keep public release gated until those item-specific and platform gates are cleared.

## Addendum — owner-authorized targeted recipe corrections (2026-11-21)

- **Breakfast 03:** removed only the trailing publisher-style “Recipe Updates / Based on earlier review...” editorial block from the existing Make Ahead direction. The make-ahead, storage and reheating instructions remain verbatim. Ingredients, measurements, yield, cooking steps and introduction are unchanged. The corrected record is ready for owner review; its use in a public release remains subject to rights/content clearance.
- **Snack 07:** the ingredients are walnut halves coated with egg white, maple syrup and spices; they do not describe a mixed assortment. “Wholesome Snack Mix” is therefore not proposed as an accurate title. Recommended neutral title for owner review: **Maple-Spiced Walnuts**. The current title, recipe text and data remain unchanged until the owner approves a title.
- All other 76 catalog entries, the three featured recipes, saved items and the premium UI are unchanged. The DRI member gate remains OFF. Lunch 11 attribution/rights, featured recipe authorship, and the two nutrition-panel treatments remain separate gates.
- Updated JSON SHA-256: `a50ad9ce6daeccc08dc00da92794886b24cb516e0515e685651af3d45c9c7375`. The provenance ledger now records pre-correction and current per-record hashes and the Snack 07 title proposal.
- Focused recipe data-integrity tests: **4/4 PASS**; `npx tsc --noEmit` PASS; `npx expo lint .` PASS. Tests verify 75+3 inventory, Breakfast 03 exact edit/make-ahead retention, provenance hash alignment for every record, and that Snack 07 remains unchanged pending owner review.
- No publication or Production change occurred. Next: owner reviews the Breakfast 03 correction and chooses whether to approve “Maple-Spiced Walnuts”; resolve the existing recipe rights and integration gates before any release.

## Addendum — owner approval of targeted recipe corrections (2026-11-20)

- **Breakfast 03 — Muffin-Tin Omelets:** owner accepted the already prepared removal of only the unrelated publisher-style “Recipe Updates” paragraph. The ledger now records the correction as owner-approved; all recipe content, including make-ahead/storage/reheat directions, remains intact.
- **Snack 07:** changed only the title from “Anti-Inflammatory Snack” to owner-approved **“Maple-Spiced Walnuts”**. Ingredients, measurements, serving size, introduction, preparation directions and nutrition record are unchanged. The ledger retains the previous title and proposal history and records the exact current record hash.
- **Library integrity:** all 78 IDs and category counts remain 23/22/21/9. Compared with the prior committed catalog, only Snack 07’s title field changed; Breakfast 03’s previously approved correction was already present. All other 77 record hashes remain at their prior values.
- **Separate publication gates remain:** verify Lunch 11 attribution/permissions; verify authorship/permissions for all three featured recipes; keep the unverified Really Green Smoothie and provisional Veggie Sandwich nutrition panels hidden; automated DRI recommendations remain OFF. No recipes are published by this change.
- Focused catalog/ledger tests and TypeScript/lint validation are recorded with this commit. No Production changes or deployment.


## Addendum — Build 69 physical meal-recognition evidence reconciliation (2026-11-30)

This corrects the Scan My Meal release-readiness row above without rewriting the historical 2026-11-21 status.

### What the records establish

- **Physical test completed:** Session 3's Build 69 receipt records a signed Development app installed and launched on the iPhone. The screen showed photo review, explicit processing consent/retention text, the three-scan UTC-day notice and Analyze control. This is a pass for Build 69 installation/launch and physical UI availability.
- **Recognition result not evidenced:** The installation/UI receipt says the previous failed-analysis message remained visible and Analyze was not tapped during that specific install/UI check. Separately, sanitized Development logs recorded three analysis requests at `2026-11-28T19:31:56Z`, `19:34:18Z`, and `20:34:27Z`; each returned HTTP 400 during handler request/image validation, before Redis reservation and before OpenAI. They consumed no server-side scan reservation and incurred no provider charge; the client may have consumed a local attempt count. Logs omit the exact failed predicate, so a MIME/signature mismatch is plausible but not proven.
- **Owner recollection:** The owner recalls a successful physical recognition test. The reviewed Build 69 receipt, sanitized provider logs, Session 3 reports, and canonical entries do not contain a successful provider response, recognized-food result, or confirmed diary save. This evidence gap does not disprove an unrecorded test; it means success cannot be verified from retained records. Do not ask the owner to repeat the same test solely to reconcile the recollection.
- **Latest implementation is a separate acceptance:** Build 70 added local JPEG/PNG/WebP signature-to-MIME preflight and actionable invalid-image handling after the Build 69 failures. The November 28 Session 3 report first recorded Build 70 as built/signed and not yet installed; a later same-day receipt confirms Build 70 was installed on both devices. That later receipt says the iPhone could not be launched because it was locked and no photo-recognition request was made. Subsequent available physical-install receipts do not document a successful recognition result. Do not treat Build 69's UI pass or its failed requests as acceptance of Build 70 or any later archive.

### Corrected physical acceptance checklist

- [x] Build 69 installed/launched on iPhone; photo-review UI and consent disclosure visible.
- [x] Historical Development requests diagnosed to the input/image-validation boundary; none reached OpenAI. Exact predicate remains unknown.
- [ ] Locate any retained artifact from the owner's remembered successful test (result screenshot, sanitized request/response receipt, or exact build/date) if available; no retest is needed just to search for this evidence.
- [ ] For the next signed mobile archive, record source commit, archive/manifest hash, installed build readback, and the embedded recognition gate state. Coordinate this with Session 3's unified archive; do not assume a SoulGolf Build 78 archive contains the intended SoulFuel source or gate state without inspection.
- [ ] Keep recognition disabled by default. A one-photo Development acceptance requires separate owner authorization for a bounded test window, explicit in-app consent, verified Development-only handler/config, a non-sensitive meal image, and one request with no retry. Confirm the result is editable, uncertain/nullable values are not fabricated, and nothing is saved until member confirmation. Confirm sanitized provider response and exact token cost, then turn the temporary gate back off.
- [ ] After separately authorized call, verify one confirmed entry appears in the selected diary meal and survives app reload; do not interpret synthetic fixtures as physical/provider acceptance.

### One-request cost proposal (not authorized for execution)

The November 28 Development configuration record states `gpt-5.4-mini`, a `$0.02` per-request application-side reservation, a `$0.16` shared daily budget, a three-scan member/day cap, and the server feature flag enabled. Build 69 also embedded its Development owner-field recognition gate. No configuration change was made in this evidence review; these historical enabled settings must not be mistaken for a disabled safe default. For a single controlled test, propose lowering the shared daily budget and member cap to one `$0.02` reservation, while retaining the per-request `$0.02` reservation; no retries. The existing `$0.16` daily setting is not an appropriate single-test cap. This reservation is an atomic application admission/budget control, **not a guaranteed provider invoice ceiling**.

Current public model pricing is `$0.75/1M` input tokens and `$4.50/1M` output tokens for GPT-5.4 mini. The handler's 900-token output ceiling costs at most about `$0.00405`; the documented low-detail image limit is 6,144 patches with a 1.2 multiplier (at most about 7,373 image tokens, or `$0.00553`). Together, image plus maximum output are about `$0.00958`, before prompt tokens. A `$0.02` reservation leaves about `$0.01042` for prompt input (about 13,893 tokens at the published rate), so the proposed one-request budget is plausible if the actual prompt remains within that bound and Session 4 verifies its reservation estimate. No successful Build 69 provider usage record exists from which to calculate an actual charge. Exact billed cost remains unknown until a successful response reports usage. OpenAI project spending limits are not instantaneous hard ceilings and may be exceeded slightly during enforcement lag; do not describe them as an absolute hard cap. Before any authorized request, Session 4 must verify one-call shared budget/reservation behavior and privately confirm project-level spend controls. References: [GPT-5.4 mini pricing](https://developers.openai.com/api/docs/models/gpt-5.4-mini), [image token calculation](https://developers.openai.com/api/docs/guides/images-vision), and [OpenAI project budget behavior](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform).

**Status:** Historical Build 69 physical install/UI = PASS; owner-recalled historical success = not corroborated by retained evidence and not disproven; Build 69 logged requests = 3 rejected before OpenAI; Build 70 was later installed but recognition was not exercised; latest-source physical recognition acceptance = NOT VERIFIED. At the last recorded configuration check, the Development server flag was enabled, so do not describe the current backend as disabled; do not make another request or change configuration without authorization. Require both mobile and server gates OFF in a new default-safe archive/test setup, with a separately authorized one-request test window if acceptance is still needed. No provider call, activation, deployment or installation was performed for this reconciliation.

## Addendum — proposed six-scan member allowance and Build 78 acceptance boundary (2026-11-30)

- The proposed paying-member meal-photo recognition allowance is updated from **3 to 6 validated provider-dispatch attempts per entitled member per UTC day**. The server setting `SOULFUEL_MEAL_SCAN_MAX_DAILY_SCANS` must remain authoritative so the limit can change without a mobile release. This policy applies only to AI photo recognition; manual food logging, food-name/portion corrections, and diary corrections remain unlimited.
- Invalid authentication/entitlement/request/image validation must fail before Redis allowance reservation and provider dispatch. The mobile client now checks JPEG/PNG/WebP signatures against MIME before sending. Server validation remains authoritative. Once a valid request is atomically reserved for provider dispatch, a provider failure is not automatically refunded; request-ID replay must not create a second reservation or provider charge. No automatic retry is allowed.
- Retain server-verified membership entitlement, authenticated per-member rate limits, atomic request-ID deduplication, and the global application spending budget. The six-scan ceiling does not override any independent rate or budget guard.
- **Implementation blockers:** Session 4's reviewed source currently accepts at most 5; it must be revised in its own worktree to allow 6 and tested for 6 accepted / greater-than-6 rejected before a future configuration change. Session 3's current app still has a fixed local limit of 3 and fixed “Up to 3 scans” copy; Build 78 must integrate the corrected Session 1 source or remove the local counter and use server rejection as authoritative. Neither active Session 3 nor Session 4 worktree was modified here.
- Read-only Development inspection confirms function v4/JWT and source equivalence with Session 4's source, but names-only secret metadata cannot prove current effective values. Last recorded Development settings remain three scans/member/day and recognition enabled. No hosted secret, feature flag, function, or Production value was changed.
- Build 78 physical acceptance remains **one owner-authorized request maximum**, with no retry and the existing `$0.02` request reservation; the six-scan policy does not authorize six physical calls. Recognition remains off in Session 1 client source (`SOULFUEL_MEAL_SCAN_ENABLED=false`).
- Offline client validation now covers exact mobile payload shape and local signature/MIME rejection. Tests use synthetic JPEG/PNG/WebP byte fixtures; no representative iPhone meal-photo fixture was available, so this is not evidence of model accuracy or a successful physical request. The earlier owner-recalled Build 69 success remains uncorroborated, and the latest implementation still requires one controlled physical acceptance after separate activation approval.
- Detailed policy and Session 3/4 handoffs: [`SOULFUEL_MEAL_PHOTO_RECOGNITION_ALLOWANCE.md`](../membership-policy/SOULFUEL_MEAL_PHOTO_RECOGNITION_ALLOWANCE.md).

## Correction — Session 4 v5 allowance contract received (2026-11-30)

Session 4's owner-confirmed update supersedes the earlier source-bound-at-5 blocker above. Session 4 source commit `e23badcf8e1dea7471654c9d8e46067c4630484f` now permits six scans/day and emits `scanAllowance { dailyLimit, remaining, resetsAtUtc }`; its backend suite now tests the six limit, invalid image rejection before reservation, duplicate request idempotency, and allowance/reset metadata. The owner reports Development function v5 ACTIVE/JWT enabled with manifest hash `085d3a16d92009f6c9f31887b732dbbe3d73e5476a770d7c9f58806765072a45`. No secret or feature flag was changed during deployment; this remains an owner-confirmed report rather than an independent hosted query.

Session 1 now accepts and validates the v5 allowance object on success and daily-limit errors and displays the last server-reported allowance/reset timestamp. It still does not use a client-side quota; feature recognition remains source-disabled. Session 3's active app still contains the fixed three-scan local counter and copy, so that must be removed/integrated before Build 78. The guarded Development config procedure would set the max to six while keeping the server recognition flag false, but has not been executed. Effective runtime limit remains unknown until a separately authorized response returns the value. No provider request, hosted setting change, or physical recognition test occurred here.

Session 1 follow-up commit: see canonical receipt and source commit for this update; focused mobile tests now include v5 allowance metadata validation/preservation. Session 4 reports its updated backend suite at 16/16 PASS. Build 78 physical acceptance remains one authorized request, no retries; the general six/day limit does not increase that test allowance.
