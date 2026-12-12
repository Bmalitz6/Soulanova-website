# Session 3 — Approved reference images matched in the native app

Both original PNGs were located and opened directly in Downloads. This supersedes the earlier missing-attachment limitation; no new design direction or raster mockup UI was introduced.

- `/Users/bob/Downloads/a_premium_golf_app_ui_screenshot_mobile_portrait.png` — SHA256 `b89a6be5234ad4113040ee6d670db1b3fc4f8393dd0c2d8cf2916c0a84f010ad`
- `/Users/bob/Downloads/SoulGolf_Individual_Hole.png` — SHA256 `21845e0f8a924804c9f81354801cf6aa0962b950b30dafdd652a70b613d2dd80`

## Applied comparison

- Hole List: scenic authorized fairway artwork, centered italic SoulGolf branding and gold ornament, overlaid Back navigation/course name, inline real tee options, joined course facts, cream compact rows with green/gold hole badges and horizontal per-hole Google satellite miniatures on the right.
- Individual hole: compact photographic Soulanova/SoulGolf masthead, Back to Hole List, actual course/hole title, joined par/distance/handicap strip, large satellite surface, native Fit and zoom controls, grouped green marker labels and cream/forest/gold navigation footer.
- Thumbnails fit only their own validated hole geometry/endpoints and use the native SDK, with no tile extraction, snapshots or imagery cache. At most four visible miniature SDK maps are mounted.
- Grouped Back/Center/Front rows use explicit reviewed markers only; unknown values show a dash. Green references are never relabeled center or pin. Unsupported hazard/carry fields are withheld. Preview distances are explicitly separated from actual fresh GPS.
- Existing authorized decorative `fairway.webp` is unchanged and is not represented as a course-specific aerial. The mockup images, illustrative shapes, names of unavailable tees and sample numbers are not embedded in the application.

## Preserved

Clubhouse, compact Tee Times, Golf Bag, course discovery, independent satellite overview, member/source binding, local 18-hole navigation, original RAM expiry, duplicate-charge protection, Watch contract and shared GPS ownership remain intact. No parser/native/Swift/credential changes, provider calls, new grants, new Metro process or installation.

## Validation scope

658/658 JavaScript tests; TypeScript and lint clean. Source-component coverage includes 320/390/430 widths and large type; new tests cover native Fit/zoom and detached-map safety, truthful grouped markers and endpoint-based horizontal thumbnails. Platform exports are recorded in the delivery receipt. These are internal offline fixtures, not customer-facing demo data or physical acceptance.

Physical owner review remains required. Session 5's reviewed multi-course Otterkill contract and separately authorized, unexpired actual data remain prerequisites for the complete 36-hole real-course test. Scorecard distance units remain unconfirmed where not supplied, so raw scorecard values are not falsely suffixed yards. No new paid retrieval is authorized by this visual change.
