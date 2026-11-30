# SoulFuel Meal Photo Recognition Allowance

**Policy revision:** 2026-11-30  
**Status:** Proposed paying-member policy; Development implementation/configuration and activation are not authorized by this document.

## Member allowance

- Proposed allowance: **up to 6 validated meal-photo recognition attempts reaching provider reservation per entitled member per UTC day**.
- The value must be controlled by the server setting `SOULFUEL_MEAL_SCAN_MAX_DAILY_SCANS`; mobile binaries must not contain an authoritative daily count or reserve allowance locally. Changing this value must not require a mobile release.
- Existing authenticated per-member rate limits, atomic Redis request deduplication, and the shared application spending budget remain in force. The allowance does not bypass the existing server-verified membership entitlement.
- This limit applies only to provider-backed meal-photo recognition. Manual food entry, editing/correcting foods, portion changes, and diary corrections remain unlimited and do not consume photo scans.

## Validation, charging, and idempotency

- Authentication, entitlement, request schema, image size, MIME and image-signature validation must complete before the member allowance is reserved. A request rejected by these validation checks consumes no member scan allowance and must not reach the vision provider.
- On-device MIME/signature preflight is a usability safeguard; server-side validation is authoritative. The current Session 1 client preflights JPEG, PNG and WebP signatures before making the request.
- A valid request is reserved atomically once using its request ID before provider dispatch. Replaying the same request ID must not increment the member counter or dispatch/charge the provider a second time.
- Once a valid request has passed validation and been reserved, provider/network failure does not refund the attempt automatically. This prevents client retries from duplicating provider charges. The app must not automatically retry recognition.
- Daily member allowance is measured on UTC-day boundaries. Member limits and the global spend guard are independent: reaching either one rejects the request. Application reservations are not a substitute for provider-side billing limits.

## Build 78 acceptance boundary

The general proposed six-scan member allowance does **not** authorize six acceptance requests. The Build 78 physical acceptance remains exactly **one owner-authorized request**, with the existing per-request application reservation capped at **$0.02**, no automatic retry, and no second request. Recognition stays disabled unless the owner separately authorizes temporary Development activation after verifying the signed Build 78 source and effective hosted configuration. No setting or hosted state was changed for this policy update.

## Current implementation and handoffs

1. Session 4's source update (`e23badcf8e1dea7471654c9d8e46067c4630484f`) now defaults to 6 and accepts a maximum of 6; 7 fails closed. Backend tests cover the limit, validation-before-reservation, duplicate request IDs, and the response allowance. Owner reports Development function v5 ACTIVE with `verify_jwt=true` and source manifest SHA-256 `085d3a16d92009f6c9f31887b732dbbe3d73e5476a770d7c9f58806765072a45`. The deployment itself made no secret/flag changes. This is owner-confirmed, not independently queried in this Codex environment.
2. Session 4's v5 success and daily-limit response includes `scanAllowance: { dailyLimit, remaining, resetsAtUtc }`. Session 1 now validates and preserves that metadata, displays only the last server-reported value/reset time, and uses allowance data from a daily-limit response. Mobile validation accepts any safe positive integer limit rather than embedding the current six-scan policy, so server adjustments do not require a mobile release. The display is informational; it does not enforce or reserve a mobile-side quota. Session 1's recognition source gate remains false.
3. Session 3's current mobile tree still has a fixed local three-scan counter and “Up to 3 scans per UTC day” copy. Build 78 must consume the corrected Session 1 mobile source or remove that local quota and fixed copy. The server remains authoritative. Session 1 did not edit Session 3's active tree.
4. Session 4 prepared `supabase/review/20261130_soulfuel_six_scan_dev_config_owner.sh` to configure the Development max at 6 and explicitly set recognition disabled. It has not been run. Supabase names-only secret metadata cannot prove effective values; the actual effective limit remains unknown until an authorized response reports `scanAllowance.dailyLimit === 6`. Do not make a provider request to verify it absent separate acceptance authorization.
5. No representative iPhone meal-photo fixtures were available in the reviewed local test directories. Offline tests use synthetic image bytes and cannot establish model accuracy.

## Release controls

- Do not activate recognition, change hosted secrets, deploy functions, send provider requests, or change Production under this policy record.
- Keep recognition default-off in source until separate activation authorization.
- Before the one-request Build 78 acceptance, verify the actual signed archive contains the final source, confirm the Development project and effective server configuration through an approved sanitized method, and set the independent one-request test limit/budget. Disable temporary access afterward as separately authorized.
