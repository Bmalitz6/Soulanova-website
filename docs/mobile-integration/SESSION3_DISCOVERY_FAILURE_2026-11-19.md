# Session 3 — November19 discovery failure and premium selector

## Verified cause

Both normal course selection and Find Tee Times share the same `CourseBookingDiscovery(new OpenGolfProvider(), ...)` in the host. The public provider endpoint/base has not changed since the existing November16 provider-access classification commitcab149c; no new key/environment setting was introduced by the presentation refactor. No replacement provider was enabled.

Direct checks from this Mac: DNS resolved; `/llms.txt` HTTP200 confirmed the existing `/api/v1/courses/search` route and free discovery parameters. The app route returned HTTP500 after about20seconds with sanitized JSON `error: "error code: 522\n"` (provider-origin timeout). Short8/12second requests timed out first. The alternate root-advertised `/v1/courses/search` returned HTTP200 but zero courses for both StonyFord and stateNY. That is not evidence of working discovery and was NOT substituted. No STRACKA or paid calls occurred. Official public references: https://api.opengolfapi.org/llms.txt and https://opengolfapi.org/ . This evidence diagnoses provider-origin failure, not a proven configuration regression or course unavailability. Live nationwide results are NOT restored yet.

## Corrected local defects

- NearMe previously set searched=true after exceptions and unconditionally rendered No matching courses; the actual error sat in hidden CourseInformation. Added explicit searchError status, immediate visible failure, no empty-result claim on failure, and reset on successful search.
- TeeTimes now suppresses its empty-result panel during errors. Existing verified booking/account/phone links and explicit directory remain available; no fabricated nearby distances or fallback provider.
- Search-only timeout now25seconds to allow the observed~20second upstream response to resolve accurately. Other requests retain12seconds; external cancellation, cooldown and one-request/no-auto-retry safeguards remain. JSON parsing, network and timeout failures are distinct.
- Automatic NearMe search occurs once only if an existing foreground permission is granted and the current member/app remain eligible. The check cannot prompt. Denial/unavailable permission leaves manual search available. Actual fixes use the existing exclusive one-shot location lease; no changes to SoulWalk/SoulSafe/Golf distance or Watch ownership.
- Added explicit Verified booking links action on NearMe failure. It is the existing limited directory, not claimed nearby/radius search.

## Premium UI

Selection now uses the existing scenic photographic header, premium photographic compact cards, NearMe/Recent/Browse tabs, forest primary search actions and ivory/gold radius controls. Source/test fixtures remain isolated from customer data. Approved Clubhouse/hero/six cards/bottom tabs unchanged. Existing HoleList/GPS UI, licensed retention and receiver behavior are retained. Missing exact distinct NearMe/Recent/Browse reference files remain an owner comparison requirement; do not claim all four approved designs were located/matched.

## Validation and remaining gate

666/666 JavaScript tests PASS; TypeScript/full lint and iOS/Android JavaScript exports PASS. New tests verify provider500/network/invalidJSON one-call behavior, error-vs-empty UI, permission-granted/denied auto-search, account protection, original receive/background lifecycle and unchanged Clubhouse/gateway/parser. These are local tests, not a physical recovery PASS.

Owner can review refreshed existing8086 UI. Nationwide discovery needs a healthy OpenGolfAPI search response; no additional paid data authorization can fix this external failure. Preserve working independent satellite maps, TeeTimes directory, Bag, Watch and all other programs.

## Owner Watch update

Owner reports physical Ultra3 directly paired with Mac, visible in XcodeDeviceHub, watchOS27.2.1. Record as OWNER-REPORTED pairing/discovery PASS only. Resume read-only CoreDevice discovery and existing reviewed Watch install workflow after current delivery; no repeat pairing troubleshooting and no inference of Golf data/Watch workout acceptance.
