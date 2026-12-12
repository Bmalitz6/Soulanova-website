# Session 3 — reviewed directory receiver extension

Scope: offline native integration only. No live authorization, provider dispatch, certificate issuance or enrollment changes.

## Source boundary

Session 5 `e85ab4e5b2d376dff829ffca4c9e3c4e62e20984` supplies the exact `complete-course-discovery-bindings.mjs` contract, copied byte-for-byte and recorded in `associationV2/SOURCE_MANIFEST.json`. Only its two reviewed associations are accepted: `directory:otterkill` → `2FYFPX7Z`, `directory:stony-ford` → `2XS4FGGP`. The source is explicitly `SoulanovaVerifiedDirectory`, never a fabricated OpenGolf UUID. A signed V3 policy must contain the exact reviewed association, including evidence reference. Legacy OpenGolf policies remain supported.

The native module advertises `supportedCompleteCourseDiscoveryProviders`. Existing binaries without that constant retain the old OpenGolf-only path. Directory policies exclude the four pre-extension native source commits listed in the pinned Session 5 helper. The final build must carry its actual reviewed source commit and unchanged parser-source SHA `1a62fe24684c66844fdc0b3e606699e0e804d7afae6b82294537df4360984ef5`.

JS maps only approved directory rows (or independently matched recovered public rows) with the correct official booking key/URL, course name, locality, region and optional postal/address/bounds checks. Native performs its own signed-policy checks. Member-scoped stable selection identity allows the same verified course to retain valid RAM data when a public listing replaces a directory row. No lifetime is extended and no expired data is recovered.

## Verification

- 701/701 mobile tests passed, including four new actual-directory-to-native-preparation, conflict, legacy-capability and directory-to-public RAM/18-hole/expiry cases.
- Offline ECDSA policy signer/native executable interoperability passes for both directory associations and both existing OpenGolf associations. Wrong provider/key/name/city/region and modified reviewed tuples fail closed. JSON/Swift projections agree with the exact pinned source helper.
- TypeScript, full mobile lint and iOS SDK Swift typecheck passed.
- iOS/Android JavaScript exports passed. Actual signed Development build fdab179 passed (88 seconds), reusing existing signing/profiles; app and embedded Watch strict signatures and paired-profile eligibility verified. The linked native code contains the exact directory capability and unchanged parser hash. Receipt: SESSION3_V3_SIGNED_BUILD_fdab179_2026-11-19.json.
- Tests use generated schema fixtures only; no fixture appears in the customer application and no provider call is made.

## Delivery and physical gates

Renderer `4167257` is already served by existing Metro 8086 and preserved as a signed rollback. This extension requires a reviewed new Development binary; a JavaScript-only reload cannot add a native capability. The existing Secure Enclave key/enrollment must be reused. Session 5 must review the new commit and prepare matching inactive policy metadata before any future separately authorized activation. No spending authorization is inferred from local tests.

At this milestone the physical iPhone is disconnected. Actual iPhone screenshots/installation remain pending; HTML or source-test renders are not physical acceptance. The physical Watch opened successfully, showing an active SoulWalk session; it was preserved without stopping or modifying that session. No new Golf Watch delivery is claimed.

Golf Bag migration remains review-only at `supabase/review/20261119_soulgolf_member_bag.sql`, SHA-256 `574a82681d6ce742e10fb35d11bedde46008ab36d7121d2eeccb9a143ae93dd9`. Owner approval for that exact Development-only DDL plus Session 4 schema/preflight/RLS verification is required before applying it. No backend migration or cloud Bag UI activation is included here.

Existing Metro 8086/PID30564 serves delivery `4c674e021c0f4a38d27f5a0e9db68f01d0545c95`, bundle SHA `56435d8e10095ccf95b2b9401bac1f19b921284a32c72c6551416730606c36ef`, HTTP 200, with renderer and capability markers verified. No restart, native installation or live activation.

Session 5 bounded review requested two recovery guards: missing/blank city remains optional under the native contract, while a supplied conflicting city is rejected; malformed optional ZIP/address and identity field types return no binding instead of throwing. Both corrections are implemented and included in the 701 passing tests. This preserves RAM across a valid city-omitting public recovery without weakening exact signed directory association or extending expiry.
