# Tee Times booking, accounts and calling — November16, 2026

Owner-observed PASS preserved: Find Courses Near Me works on physical iPhone8084, nearby results display. Existing search, city/ZIP, four radii, enrollment/Explore/Watch contracts and external browser fix preserved.

## Actions implemented
Book a Tee Time prominently opens only the original exact official booking URL. New compact TeeTimeActions component reuses premium UI styles, 44pt minimum actions and wrapping secondary controls; no oversized hero/cards.
Create a Course Account appears only for the reviewed Otterkill login/registration entry, using the unchanged booking URL. Account, phone and eligibility metadata are a reviewed static registry; provider-returned phone/website/registration strings never become trusted actions. No external password/email fields, backend account writes, payment or booking confirmation tracking were added.
Call Pro Shop uses verified McCann direct number. Otterkill/College Hill main numbers are labeled Call Club/Call Course, with ask-for-pro-shop disclosure, not invented direct extensions. tel: is constructed only from an exact reviewed E.164 number; USSD, extensions, arbitrary numbers and alternate schemes rejected. All browser/phone callbacks preserve Linking's receiver.

| Course | Booking | Registration evidence | Phone | Access |
|---|---|---|---|---|
| Otterkill | Original foreup booking20203 | Public HTTP200 page title identifies club; text/html templates template_log_in / template_register / template_log_in_page contain Sign up for free / Register / Register Now. Open same login URL, not an invented signup path. Availability for a particular membership is unverified; no submission tested. | 845-427-2020 official main club contact; not claimed direct pro shop | Official site describes private club; member booking restrictions apply |
| McCann | Original CPS verify-email booking entry | Direct/self-registration route not verified. No Create action; account-options guidance and official booking portal retained. General vendor docs do not establish a course-specific enabled registration flow. | 845-471-3917 explicitly McCann Pro Shop | Official course overview explicitly public; final eligibility/availability set by course |
| College Hill | Original Prophet CollegeHillV3 login | Self-registration route not verified; no guessed Create action. | 845-486-9112 official course contact; direct department not asserted | Official reservation portal; confirm booking eligibility |

## Sources checked read-only
- https://www.otterkillgolf.com/ — private club and Member Login & Tee Times link.
- https://www.otterkillgolf.com/contact-us/ — club telephone/address.
- https://foreupsoftware.com/index.php/booking/20203 — club-titled public HTML and account templates verified via bounded anonymous GET. No cookies, tokens or HTML retained or printed; label-only evidence recorded. General web tool403 is not evidence of physical browser failure.
- https://www.mccanngolfcourse.com/golf — public-course status, booking requirements, pro-shop number.
- https://www.mccanngolfcourse.com/contact-us — McCann Pro Shop and College Hill contacts.
- https://www.mccanngolfcourse.com/college-hill-golf-course — exact course booking link and telephone.
- Official CPS Online Reservation v4 Overview documents Create Account generally; this alone was not used to mark McCann/College Hill registration verified.

## Safety and validation
Strict booking/registration URL equality and HTTPS checks; native Phone handoff only for allowlisted exact number. No external credentials collected/stored. Success acknowledges browser/phone handoff only, never successful booking/account/call completion. Missing/unknown records expose no invented actions. Account registration does not grant course membership or tee-time eligibility.
507/507 full JS tests PASS; TypeScript/full lint checked. Tests exercise exact booking URLs, account-route allowlist, nonexistent signup rejection, phone injection rejection, bound native handlers, error messages, compact sizing and missing-data actions, plus existing nearby/discovery/receive/Explore/Watch regressions. Synthetic native tests are not physical Safari/Phone acceptance.
No new provider, STRACKA calls/credits, booking/account creation, actual telephone calls, Production changes, native rebuild or service restart.

## Delivery / owner acceptance
Premium-worktree owner must apply only these action/screen/type/registry changes and test updates; preserve dirty membership/App/native work. After8084 bundle verification: reload premium app > Tee Times > browse directory. Verify Book a Tee Time opens each original official portal; return without booking. At Otterkill, Create a Course Account should open same portal and let owner inspect Sign up/Register without submitting. At McCann verify Call Pro Shop opens Phone prompt showing845-471-3917; cancel without calling. Otterkill and College Hill use labeled main contact, likewise inspect/cancel. Check a nearby course without reviewed contact data has no invented booking/account/phone action. Physical acceptance and external portal per-user eligibility remain pending.

Delivery gate: implementation540b50f passed507/507, TypeScript/full lint. Latest8084 iOS bundleHTTP200 still lacks new Book a Tee Time/Create a Course Account/Call Pro Shop markers while Nearby remains present. Premium owner was sent exact scoped files; no application confirmation received. No direct edits to that worktree. Ready patch /private/tmp/session3-tee-times-booking-540b50f.patch contains only four runtime and two test files. Pending premium-owner application and served-bundle verification before physical retest. Physical booking/account/Phone acceptance NOT TESTED. No native rebuild is required for this JS-only patch.
