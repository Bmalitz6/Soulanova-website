# Session 3 — offline adapter proposal / contract review

Reviewed Session5 commit19ffb90f05d983eac16194dc87e494bcfdfe38ce: developer/session5/normalized-hole-outlines-v1.d.ts and SESSION5_GEOMETRY_RENDERING_CONTRACT_V1_2026-11-18.md. GO for separate outline-only adapter preparation, NOT mounting, real-data handling, transport activation or device acceptance. No application edits made.

The new DTO is compatible in principle with an additive native SVG consumer without scorecard data. Do not coerce it into DeliveredGroup or invent course/tee/par/yardage. Preserve premium Home, legacy full-detail flow, Metro8084, Watch metadata transport and shared location ownership.

## Proposed boundaries, not implemented

1. Native bounded in-process decode -> dedicated runtime validation/association -> HoleOutlinesV1 -> separate in-memory member/installation-bound store -> unfilled source-chain SVG. Reuse projection only after coordinate/camera review; do not reuse legacy DTO acceptance or implicit feature-name aliases.
2. Expected authorization/identity/deadline context must come from trusted host state. Matching caller-supplied binding strings/review-state tags alone cannot establish authorization. Validate exact publicId/layout index/layout ID/holeId/number against actual selected source row; reject missing/ambiguous/duplicate association. Nullable layoutId is not a license to skip index/row identity.
3. Enforce all published decoder and point limits before allocation where possible. JS character counts are not byte/decompression limits. Node zlib is unavailable in RN. Select/review an existing supported native decoder before adding dependencies or native changes; parity and malformed/zip-bomb fixtures are required. No transport activation is implied.
4. Preserve every accepted point/group/index exactly; never close, merge, simplify, dedupe or fill. Keep WaterPath distinct/unreviewed. Quarantine invalid groups by bounded index/reason only. Runtime validator must enforce every false capability, pointsModified=false and fill=none, rather than trusting TypeScript.
5. Review/license/coordinate/selection evidence references must resolve through trusted local review context. CRS remains unconfirmed: no EPSG claim. Independent bounds and selected-hole association are actual display gates, not metadata copied from source itself. Camera fitting may not hide outliers or substitute geometry.
6. Keep original acquisition deadline and earliest host/license/grant deadline. Clear on background, account/logout/revoke/expiry/tamper/uncertain clock; reject late async completion. Never extend on mount, selection or rerender. Existing public fictional round metadata is separate; do not infer licensed round retention or Watch polygon permission.

## Proposed synthetic-only acceptance matrix (NOT EXECUTED)

- Correct reviewed selected hole: exact named coordinates/source indices/order preserved; no scorecard needed.
- Blocked/unresolved evidence: no rendered output; reject forged review flags/binding/capabilities.
- Wrong publicId/layout/hole, ambiguous duplicate IDs, missing hole1: reject, never attach by array index.
- Open/closed/multiple groups: preserve point count/order/explicit closure; no generated closing segment/fill.
- WaterPath and unknown/numeric enums: distinct source role or quarantine; no water polygon alias.
- Nonfinite, zero-zero, swapped/out-of-bounds points: reject/quarantine without correction.
- Exact count/byte thresholds and one-over limits: bounded failure, no downsampling.
- Compressed/uncompressed parity, invalid Base64/compressed bomb: same accepted DTO or safe bounded rejection.
- Expiry/background/logout/account-switch/revoke/late result: no retained geometry or deadline extension.
- Renderer props: Polyline/fill none, no Polygon, no targets/F-C-B/distances/imagery claims.
- Home/TeeTimes/legacy DTO/Watch/location ownership unchanged.
- Sanitized diagnostics only; no coordinates, bindings, raw labels or payload snapshots in logs/Git.

## Exact next implementation gate

Owner scope must authorize offline adapter/fixture implementation in an agreed isolated mobile source, with pinned contract and decoder choice. The serving premium worktree is dirty; do not overwrite or mount this proposal there. Offline fixtures require no provider request. Transport requires a separate reviewed native GPS endpoint/security/permission design; the old full-detail proxy cannot be executed unchanged. Real payload is gone: receipts cannot produce an Otterkill screen. Any new acquisition needs separate owner approval after consumer/delivery gates pass. No paid request, provider data recovery, install or deployment authorized here.
