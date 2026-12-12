# Session 3 — receiver architecture correction, no new provider request

## Confirmed failure

The newly authorized Stony Ford transaction dispatched once at 2026-11-18T23:45:07.116Z and returned provider HTTP 200 (328019 bytes). A protected, sanitized native receipt records 18 root rows, one course, six tee cards containing nine rows each, 108 decoded GPS records, zero accepted tees and `TEE_CARD_NOT_18: 6`; final issue `NO_COMPLETE_SCORECARD`. The old receiver derived GPS membership from accepted full eighteen-row tee cards, so this scorecard assumption suppressed otherwise independently associated source records. This receipt does not establish renderable geometry, actual root hole numbering, coordinates, all eighteen coverage, or posted credit debit. Original licensed RAM expired; no source data was recovered or retained.

The current consumed-request message is legitimate for this request. Additional defects were sticky course-key outcomes preventing fresh read-only readiness checks and native cached metadata taking precedence over a newly authorized signed policy. Clearing duplicate-charge history is not the correction.

## Delivered restoration

Implementation `3fd96a0`, Metro 8086 delivery `0a28d19`: Google satellite remains independently available using verified course location when reviewed individual-hole coordinates are absent. Header explicitly says Course overview in that case. A real verified individual camera remains the default when available. Clubhouse, Tee Times, Bag, Watch, discovery, GPS leases and attribution are preserved. Read-only readiness may be checked again; the same grant still cannot dispatch twice. Installed native binary remains `0630fba`; no signed build/install or service restart occurred.

## Reviewed native correction, not installed or activated

- Import exact Session 5 identity engine `3a365aa` and declarations `a4a53ec`, with explicit source hashes; import signed wire contract `7c8754c`.
- Use root hole IDs and actual unique canonical root numbers independently of tee scorecard completeness. Partial nine-row tee cards remain partial. Do not concatenate them, infer missing holes, or substitute tee-local numbering for root numbering.
- Associate GPS by actual root ID, then separately validate finite coordinates, authorized bounds, source type and bounded original shape groups. Draw source outlines only. Unknown root numbering remains unavailable; 18 root rows alone never proves an eighteen-hole map.
- Join selected tee facts by exact root ID; preserve its actual local/alternate numbering. Missing selected-tee yardage stays unavailable. Front/back tee pair IDs remain in original short-lived RAM only; no pairing semantics are inferred.
- Require an explicitly signed `root-holes-geometry-partial-tee-scorecards-v2` policy and exact new native commit/parser hash. Old eighteen-per-tee authorization cannot activate the new parser.
- Prefer a genuinely newer verified signed complete-course packet over cached policy only when member/device/course match, approval time advances and session/owner approval evidence change. Do not reset attempt history or automatically retry.
- Record additional bounded root-identity/numbered-hole counts in diagnostic v2; do not record source coordinates, scorecard values or raw licensed payloads.
- Preserve original expiry, RAM-only handling, lifecycle/security clearing, mTLS/source binding, per-grant charge protection and existing Watch contract.

## Validation and remaining gate

640/640 JavaScript tests PASS, TypeScript and lint PASS. Focused tests exercise six partial nine-row cards with independent root geometry, unknown/duplicate root numbering, exact-ID selection, old-policy denial, signed-policy replacement and preserved independent satellite fallback. These use internal existing offline fixtures, not a customer demonstration or real provider coverage claim. Export/native compilation results are recorded in the accompanying validation JSON.

No provider request, new grant, paid retry, profile activation, native install, Production change or Watch geometry transport was performed. Next is review of this native candidate and Session 5 v2 binding; real source coverage remains unverified and any later paid retrieval requires separate owner authorization. Do not ask the owner to repeat enrollment or completed retention tests.
