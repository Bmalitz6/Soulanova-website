# Session 3 — individual hole is the default course view

This implements the owner's clarification within the existing SoulGolf workstream, based on approved satellite application4569af8. The approved runtime on Metro8086 remains unchanged while real hole inputs/native reference authority are unavailable. No owner imagery demonstration, fictional course, provider request or native installation occurs.

## Implemented in isolated candidate

- Selecting a course enters individual-hole mode, initially Hole01. Reopening a still-valid RAM course explicitly selects Hole1; it does not resume the previous hole or issue another response request.
- The full-course camera is used only after the member explicitly selects Overview. Missing hole data is reported as unavailable, never silently replaced with a full-course map labeled Hole1. The existing Google course overview remains accessible.
- The native map uses the remaining screen area, with measured container dimensions, compact header, unobtrusive Fit/Info controls, a compact facts panel and horizontal/previous-next hole navigation. Google attribution is not covered. No course-search/provider/booking/bag/Watch code is changed.
- Tee-to-green camera fitting math is prepared and tested, preserving input coordinates, fitting the original points plus actual endpoints and rotating tee-bottom/green-top. It grants no GPS authority. **The heading helper is not connected to live references:** current HoleOutlinesV1 has no reviewed endpoint pair. The current validated-outline branch remains north-up until the native host provides independently reviewed endpoints with exact association/datum/expiry. No first/last ring point, centroid or image pixel is used as a fallback.
- GPS distance, par, selected-tee yardage and club suggestion have compact presentation space but remain unavailable until actual source facts/targets, units and current-fix/club inputs are authorized and verified. No default numbers or club recommendation is fabricated.

## Session 5 data and supplied imagery

Consumed committed field reconciliation4c15139. The documented full-detail path is `/courses/getCourseGroupDetail?PublicId=…`. Its `courses[].tees[].holes[]` includes exact hole IDs/numbers, par/yardage and `teeGPSCoordinate`/`approachGPSCoordinate`/`greenGPSCoordinate`. This is a documented schema, not fresh populated source. Exact course/tee/hole membership, units, datum and selected-tee semantics must be validated. Scorecard tee/green references form an orientation-reference pair; they are not front/center/back or live-pin targets.

The supplied STRACKA Stony Ford Hole1 rendered and aerial-backed images were inspected privately in place. Their tee-bottom/green-top hierarchy informed this layout; no images, geometry or printed yardage labels were copied into code, Git, Metro or a public asset. The screenshot's par/yardage label is not promoted to selected-tee API facts. Owner-supplied Golfshot/GolfLogix remain product references; proprietary assets are not copied.

Provider permission to combine STRACKA and Google and display supplied imagery is now established as owner-relayed Ryan guidance, not an outstanding general permission request. The remaining whole-hole image issue is technical: no supported per-hole image locator/georeferencing is identified by current public schema. `profileImage`/`coverImage` are course-level; tileSet codes are not URL templates, and green slope/elevation images are separate operations. No extra image operation is called. The provided PNGs need a reviewed bound native image channel/MIME/size/digest/expiry/lifecycle controls; existing signed outline authority is not an image grant. No new image service or transport bypass is introduced.

## Delivery and acceptance status

This is a validated **review candidate, not hot-delivered**. Installing/hot-delivering the new default without real Hole1 data would show an unavailable state; it would not fulfill the owner's real-hole acceptance. Keep approved4569af8, its photographic Clubhouse, working discovery/ZIP, Tee Times, Bag, Watch and8086 intact until source and native contract are ready. No server restart or new Metro.

The original workflow remains two courses/36holes: select Otterkill, view holes1–18 from one permitted response, return to results, select StonyFord, view holes1–18. That physical test remains OPEN. Previous paid allowances are consumed and payloads expired. No fresh request, grant or credits are authorized or consumed here. Subsequent work must connect reviewed orientation/facts/image fields through the native bound source contract, then use separately authorized fresh course delivery. No repeated enrollment/auth/decompression audit or provider-permission request is needed.

Validation:618/618 JavaScript tests PASS, TypeScript/full lint PASS; iOS/Android exports PASS. Coverage includes default Hole1/explicit Overview, valid RAM reset without a second response, every available hole control, source expiry removal, native satellite props/attribution placement and cardinal/diagonal tee-to-green camera math. These are internal checks, not physical hole imagery or live GPS acceptance. No native source/dependency/signing changes.
