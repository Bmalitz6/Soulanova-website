# Tee Times external browser fix — November16
Owner-observed PASS: restored Tee Times visible on physical iPhone8084. Owner reported generic reservation error after browsing.

Confirmed defect: TeeTimesScreen passed Linking.openURL as a bare callback. Installed React Native Libraries/Linking/Linking.js openURL invokes this._validateURL. Losing the receiver throws before native URL dispatch. Actual screen regression uses receiver-dependent native fixture: original callback fails, corrected lambda dispatches exact approved URL. This is a demonstrated code defect; no physical stack trace was captured.

Smallest correction: url=>Linking.openURL(url). Booking helper distinguishes validation-stage and browser-handoff-stage errors without revealing raw native errors. Success says only handed to browser, not that destination loaded or booking occurred. Browse is an internal directory action, never external navigation. Test confirms zero browser calls on Browse, including after a previous failure.

Destinations unchanged: official Otterkill website still publishes foreup booking20203; McCann publishes existing CPS verify-email returnUrl/search-teetime; College Hill publishes existing Prophet CollegeHillV3 login. Public documentation check only; no login/booking. Otterkill and College Hill automated fetch403, McCann reservation page reachable. Do not interpret automated403 as physical browser failure.

11/11 focused tests pass, including receive/Explore/Watch regressions; TypeScript and focused lint clean. Actual iOS browser dispatch still requires physical acceptance. No rebuild, new providers, STRACKA requests, credits or Production changes. Premium owner asked to apply only two implementation files plus test in their own worktree, no services restarted.

Session3 browser-fix delivery: full JS suite494/494 PASS. Metro8084 iOS bundle HTTP200 verified corrected bound Linking callback, new handoff success/failure text and absence of old generic error. Source/body checked only in memory. No Metro restart/native rebuild. Physical Safari/browser dispatch still NOT TESTED; owner next action: reload premium8084, Tee Times > Browse (local three-course list), then Open official reservations for Otterkill. Observe actual external browser and return; no booking required.
