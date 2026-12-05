This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Mandatory Development pre-install integration gate (Build 97 and later)

Never install a signed iPhone/Watch candidate based only on compilation, unit tests, archive signatures, or a static native review. Before every Development device installation, generate the verified candidate package with `npm run preinstall:development:candidate -- --archive ... --feature-manifest ... --review-payload ... --review-signature ... --out <candidate.json>`, obtain a fresh Session 5 read-only Development readiness receipt for that exact generated file, then run `npm run preinstall:development -- --archive ... --feature-manifest ... --review-payload ... --review-signature ... --candidate-manifest <candidate.json> --readiness <receipt.json>`. The gate verifies both signed targets and exact candidate identity. It selects readiness checks from the candidate's actual architecture: V3 candidates require signed descriptor/source-pin/cache-access/Watch-service evidence; V2 member candidates require authenticated V2 acquisition, encrypted-cache, signed-receipt, round-sync, and direct paired-Watch contract evidence. Do not require a superseded V3 issuer or Watch service for the V2 local paired-device path. No identity hashes are copied or typed between sessions.

The gate must return **GO** only when the candidate identity matches fresh Session 5 evidence for its actual integration path and the readiness check proves zero provider requests, zero credit use, no service-config mutation, and no route activation. For V2, GO means the handler contract is deployed and compatible; it does not mean provider dispatch is enabled, that a member entitlement/cache was checked, or that a Watch ACK occurred. Those are separate runtime/physical acceptance gates. Report route-control flags separately; never toggle them as part of the gate. The receipt must be current at install time (maximum age is enforced in code). The gate does not grant course access, activate routes, or authorize a transfer.

Session 5 owns read-only readiness evidence for the exact candidate; Session 3 owns producing the verified candidate package, matching readiness to the signed archive, and refusing installation on any mismatch. Do not manually copy hashes between the two sessions or hand-edit descriptors. Never weaken certificate validation, source-receipt verification, member/device binding, licensing, expiry, or provider-spending controls to make the gate pass.

## Mandatory Release Supabase configuration gate

All Release archives must bundle the environment-specific Supabase URL and publishable key. For owner-field Development archives, run the Xcode archive through `tools/owner-field-test-build-env.mjs`; its postflight checks that the exact verified Development URL and publishable key are present in the signed `main.jsbundle` without printing either value. The Xcode React Native bundling phase and `app.config.js` also fail closed when this configuration is absent or points to the wrong project. Do not install a candidate until both the signed bundle check and signature checks pass. A present JavaScript bundle alone does not prove authentication is configured.
