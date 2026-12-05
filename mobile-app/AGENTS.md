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

Never install a signed iPhone/Watch candidate based only on compilation, unit tests, archive signatures, or a static native review. Before every Development device installation, generate the verified candidate package with `npm run preinstall:development:candidate -- --archive ... --feature-manifest ... --review-payload ... --review-signature ... --out <candidate.json>`, obtain a fresh Session 5 read-only Development readiness receipt for that exact generated file, then run `npm run preinstall:development -- --archive ... --feature-manifest ... --review-payload ... --review-signature ... --candidate-manifest <candidate.json> --readiness <receipt.json>`. The gate verifies both signed targets and binds the exact iPhone and embedded Watch builds, source/archive/manifest identities, native integration commit, association hash, membership rule, signed runtime descriptor identity, recomputed source-pin set, cache-access contract/readiness, and direct Watch delivery handler/configuration readiness. No identity hashes are copied or typed between the two sessions.

The gate must return **GO** only when the candidate identity matches the current signed Development descriptor, cache access is ready, Watch delivery service is configured and its per-request authorization handler is ready, and the readiness check proves it caused zero provider requests, zero credit use, no descriptor mutation, and no route activation. Report route-control flags separately; never toggle them as part of the gate. Otherwise stop installation and report the machine-readable blockers. The receipt must be current at install time (maximum age is enforced in code). Recipient authorization and course/license entitlement remain runtime checks; the pre-install gate does not grant course access, activate routes, or authorize a transfer.

Session 5 owns automated generation of the signed descriptor from the exact reviewed candidate and its read-only `--preinstall-readiness --json --candidate-manifest` producer. Session 3 owns producing the verified candidate package, matching the returned readiness to the signed archive, and refusing installation on any mismatch. Do not manually copy hashes between sessions or hand-edit descriptors. Never weaken certificate validation, source-pin checks, member/device binding, licensing, expiry, or provider-spending controls to make the gate pass.

## Mandatory Release Supabase configuration gate

All Release archives must bundle the environment-specific Supabase URL and publishable key. For owner-field Development archives, run the Xcode archive through `tools/owner-field-test-build-env.mjs`; its postflight checks that the exact verified Development URL and publishable key are present in the signed `main.jsbundle` without printing either value. The Xcode React Native bundling phase and `app.config.js` also fail closed when this configuration is absent or points to the wrong project. Do not install a candidate until both the signed bundle check and signature checks pass. A present JavaScript bundle alone does not prove authentication is configured.
