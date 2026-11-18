# Session3 — genuine device provisioning and authorized installation

Owner authorized physical Development preparation/install based on5e70052. Added on-iPhone SecureEnclave P256 key, PKCS10 CSR, public request sharing, native public certificate/profile import with pending nonce/key/CA/client/server/SAN checks and explicit owner CA-fingerprint confirmation. Device key is never exported or substituted with a Mac key. Certificates and review profile stay app-private; existing signing-key enrollment, Apple signing, Watch and approved Home remain intact. Expired review window is distinct from missing enrollment.

Wire contract coordinated with Session5 issuer/listener df8d12e2930aa9e3fe6a245a9bedf27fa41c3ae8. Synthetic-only; no live provider request or raw licensed data. The owner's actual phone public CSR must arrive before issuance; synthetic test CSR is not used to enroll the device.

Pre-build validation:564/564 mobile tests, TypeScript/lint, DEBUG iOS SDK Swift typecheck and CSR signature verification using a synthetic test key. Physical SecureEnclave generation/import and rendering are NOT yet tested. Build/install and physical evidence will be recorded separately.

Current preparation checks: phone connected over local network, existing Development identity/team3TYC2X852W, matching Pods lock, correct Development project and0600 local config verified without exposing values.8084 was free;8081 remains untouched. Do not modify the dirty premium host. Use this explicitly approved isolated candidate for the authorized bundle, preserve existing program UI and no Watch geometry.

## Paired public-file transfer refinement

Before installation, replaced the mandatory AirDrop step with Apple paired developer transfer of two exact public files only. Native owner action creates Documents/SoulGolf-GPS-enrollment-request.json (0600, complete file protection, excluded from backup); Mac retrieves only that file. Session5 issuer validates its CSR and returns a public package; Mac copies only that package to Documents/SoulGolf-device-provisioning.json. The owner still explicitly imports and confirms the CA fingerprint natively. No app-container scan, token extraction, private-key export or arbitrary JS profile setter. Native document-picker/share fallback remains available. Full564 tests, TS/lint and DEBUG iOS SDK checks pass for this refinement. Prior b989408 signed build succeeded; final incremental signed build/install evidence follows separately.
