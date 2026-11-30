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

## Current implementation gaps and handoffs

1. Session 4's isolated source currently defaults the maximum to 5 and bounds `SOULFUEL_MEAL_SCAN_MAX_DAILY_SCANS` at 5. Session 4 must raise only the accepted upper bound to 6, add tests proving 6 is accepted and values above 6 fail closed, and preserve atomic reservation, request-ID idempotency, validation-before-reservation, per-member rate limits, entitlement checks, and global budget controls. The hosted setting must not be changed until separately approved.
2. Session 3's current mobile tree has a fixed local three-scan counter and “Up to 3 scans per UTC day” UI. Build 78 must consume the corrected Session 1 mobile source or remove this local quota and fixed copy; the server response must remain authoritative for any daily-limit rejection. Session 1 did not edit Session 3's active tree.
3. The latest read-only Development inspection found the deployed recognition function at ACTIVE v4 with JWT verification and its downloaded source matching the reviewed Session 4 local source. The names-only secret listing cannot prove current effective numeric limit or feature-flag values. The last recorded configuration remains three scans/member/day and recognition enabled; this policy task changed neither.
4. No representative iPhone meal-photo fixtures were available in the reviewed local test directories. Current offline client tests use synthetic image bytes and cannot establish actual model recognition accuracy.

## Release controls

- Do not activate recognition, change hosted secrets, deploy functions, send provider requests, or change Production under this policy record.
- Keep recognition default-off in source until separate activation authorization.
- Before the one-request Build 78 acceptance, verify the actual signed archive contains the final source, confirm the Development project and effective server configuration through an approved sanitized method, and set the independent one-request test limit/budget. Disable temporary access afterward as separately authorized.
