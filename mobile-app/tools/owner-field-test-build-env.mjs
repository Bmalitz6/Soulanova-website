import fs from 'node:fs';
import { Buffer } from 'node:buffer';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, createPublicKey } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const DEV_PROJECT_REF = 'rhkaerduobytsmezllpe';
export const DEV_SUPABASE_URL = `https://${DEV_PROJECT_REF}.supabase.co`;
export const REQUIRED_OWNER_FIELD_KEYS = Object.freeze([
  'EXPO_PUBLIC_SUPABASE_URL',
  'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  'EXPO_PUBLIC_SOULGOLF_OWNER_PREVIEW',
  'EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID',
  'EXPO_PUBLIC_SOULGOLF_DEVELOPMENT_PROJECT_REF',
]);
export const APPROVED_DEV_SIGNER_KEY_ID = '1e9be7bb2fe0ab8175f904948b2b59dc8c73301c29101bace303dc53dcbe8109';
// Build 55 carries the explicit Development-only direct-cache Watch V3 opt-in.
export const OWNER_FIELD_BUILD_NUMBER = 56;

export function parseApprovedDevelopmentSignerPin(text) {
  const values = Object.fromEntries(text.split(/\r?\n/).map(line => {
    const index = line.indexOf(':');
    return index < 0 ? ['', ''] : [line.slice(0, index).trim(), line.slice(index + 1).trim()];
  }).filter(([key]) => key));
  if (values.algorithm !== 'P-256 ECDSA-SHA256' || values.keyId !== APPROVED_DEV_SIGNER_KEY_ID) {
    throw new Error('Development signer pin is missing or does not match the approved key identity.');
  }
  const point = Buffer.from(values.publicKeyX963Base64 || '', 'base64');
  if (point.length !== 65 || point[0] !== 4 || point.toString('base64') !== values.publicKeyX963Base64) {
    throw new Error('Development signer pin must contain a canonical 65-byte uncompressed P-256 public point.');
  }
  try {
    const publicKey = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33, 65).toString('base64url') }, format: 'jwk' });
    const computed = createHash('sha256').update(publicKey.export({ type: 'spki', format: 'der' })).digest('hex');
    if (computed !== values.keyId) throw new Error('key identity mismatch');
  } catch {
    throw new Error('Development signer public key failed cryptographic identity validation.');
  }
  return Object.freeze({ keyId: values.keyId, publicKeyX963Base64: values.publicKeyX963Base64 });
}

export function ownerFieldArchiveBuildSettings(command, args, pinText, ownerUUID, nativeCommit, { directCacheWatchV3 = false, mealRecognitionEnabled = false } = {}) {
  const executable = path.basename(command);
  const xcodeArgs = executable === 'xcrun' && args[0] === 'xcodebuild' ? args.slice(1) : args;
  const schemeIndex = xcodeArgs.indexOf('-scheme');
  if (!['xcodebuild', 'xcrun'].includes(executable) || !xcodeArgs.includes('archive') || !xcodeArgs.includes('-configuration') || xcodeArgs[xcodeArgs.indexOf('-configuration') + 1] !== 'Release' || schemeIndex < 0 || xcodeArgs[schemeIndex + 1] !== 'mobileapp') {
    throw new Error('Development owner signer settings are allowed only for an explicit mobileapp Xcode Release archive.');
  }
  const pin = parseApprovedDevelopmentSignerPin(pinText);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(ownerUUID || '')) {
    throw new Error('Owner field-test archive requires the verified Development owner UUID.');
  }
  if (!/^[0-9a-f]{40}$/.test(nativeCommit || '')) throw new Error('Owner field-test archive requires the exact reviewed 40-character source commit.');
  return [
    `SOULGOLF_CACHE_SIGNER_ENV=development-owner-field-test`,
    `SOULGOLF_CACHE_SIGNER_KEY_ID=${pin.keyId}`,
    `SOULGOLF_CACHE_SIGNER_PUBLIC_KEY_X963=${pin.publicKeyX963Base64}`,
    `SOULGOLF_DEVELOPMENT_PROJECT_REF=${DEV_PROJECT_REF}`,
    `SOULGOLF_FIELD_OWNER_UUID=${ownerUUID}`,
    `SOULGOLF_NATIVE_INTEGRATION_COMMIT=${nativeCommit}`,
    'SOULGOLF_DERIVED_WATCH_ENABLED=NO',
    'SOULGOLF_LICENSED_SCORECARD_WATCH_V2_ENABLED=NO',
    // V3 is available only to an explicitly opted-in owner-field Development
    // archive. Production builds do not use this wrapper or owner-field compile
    // marker; both native and JS additionally require their signed Dev gates.
    `SOULGOLF_DIRECT_CACHE_WATCH_V3_ENABLED=${directCacheWatchV3 ? 'YES' : 'NO'}`,
    `SOULFUEL_MEAL_RECOGNITION_GATE=${mealRecognitionEnabled ? 'development-enabled' : 'disabled'}`,
    `CURRENT_PROJECT_VERSION=${OWNER_FIELD_BUILD_NUMBER}`,
    'SWIFT_ACTIVE_COMPILATION_CONDITIONS=$(inherited) SOULGOLF_OWNER_FIELD_TEST',
    'GCC_PREPROCESSOR_DEFINITIONS=$(inherited) SOULGOLF_OWNER_FIELD_TEST=1',
  ];
}

// Parse the simple KEY=value / quoted KEY="value" format used by Expo env files.
// Never return non-public values; only EXPO_PUBLIC_* entries can reach the bundle.
export function parseOwnerFieldEnv(text) {
  const parsed = Object.create(null);
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*(EXPO_PUBLIC_[A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, '').trim();
    }
    parsed[match[1]] = value;
  }
  return parsed;
}

export function prepareOwnerFieldTestEnvironment(envFileText, inherited = {}) {
  const file = parseOwnerFieldEnv(envFileText);
  const config = Object.fromEntries(REQUIRED_OWNER_FIELD_KEYS.map(key => [key, file[key] || '']));
  const missing = REQUIRED_OWNER_FIELD_KEYS.filter(key => !config[key]);
  if (missing.length) throw new Error(`Missing required Development owner-build configuration: ${missing.join(', ')}`);
  if (config.EXPO_PUBLIC_SUPABASE_URL !== DEV_SUPABASE_URL) throw new Error('Owner field-test Supabase URL must target the verified Development project.');
  if (config.EXPO_PUBLIC_SOULGOLF_DEVELOPMENT_PROJECT_REF !== DEV_PROJECT_REF) throw new Error('Owner field-test project reference must match the verified Development project.');
  if (config.EXPO_PUBLIC_SOULGOLF_OWNER_PREVIEW !== 'true') throw new Error('Owner-only SoulGolf Preview must be explicitly enabled for this signed owner build.');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(config.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID)) {
    throw new Error('Owner field-test configuration must contain a valid owner UUID.');
  }
  const directCacheOptIn = inherited.SOULGOLF_OWNER_FIELD_DIRECT_CACHE_V3;
  if (directCacheOptIn !== undefined && !['enabled', 'disabled'].includes(directCacheOptIn)) {
    throw new Error('Direct-cache V3 opt-in must be exactly enabled or disabled.');
  }
  const directCacheWatchV3Enabled = directCacheOptIn === 'enabled';
  const mealRecognitionOptIn = inherited.SOULFUEL_OWNER_FIELD_MEAL_SCAN;
  if (mealRecognitionOptIn !== undefined && !['enabled', 'disabled'].includes(mealRecognitionOptIn)) {
    throw new Error('SoulFuel meal recognition opt-in must be exactly enabled or disabled.');
  }
  const mealRecognitionEnabled = mealRecognitionOptIn === 'enabled';
  const safeInherited = Object.fromEntries(Object.entries(inherited).filter(([key]) => !key.startsWith('EXPO_PUBLIC_')));
  return {
    ...safeInherited,
    ...file,
    ...config,
    EXPO_PUBLIC_SOULGOLF_OWNER_FIELD_TEST: 'true',
    // Licensed V2 remains independent and off; V3 requires this explicit
    // owner-field opt-in plus the native owner-only check and Development URL.
    EXPO_PUBLIC_SOULGOLF_LICENSED_WATCH_V2_ENABLED: 'false',
    EXPO_PUBLIC_SOULGOLF_WATCH_DIRECT_CACHE_V3_ENABLED: directCacheWatchV3Enabled ? 'true' : 'false',
    SOULGOLF_OWNER_FIELD_DIRECT_CACHE_V3_ENABLED: directCacheWatchV3Enabled ? 'YES' : 'NO',
    // Exposes synthetic SoulFuel photo-review candidates only in this
    // explicitly designated owner-field Development archive. This does not
    // enable image recognition or invoke any provider.
    EXPO_PUBLIC_SOULFUEL_INTERNAL_FIXTURES: 'true',
    // Real photo recognition is off by default and can be enabled only with an
    // explicit build-time owner opt-in for this exact Development project.
    EXPO_PUBLIC_SOULFUEL_MEAL_SCAN_ENABLED: mealRecognitionEnabled ? 'true' : 'false',
  };
}

// Expo's EXPO_PUBLIC values must be inlined when the native Release bundle is
// generated. Validate the actual archived JS bundle, not only the source env
// file, and never include configuration values in diagnostics.
export function verifyOwnerFieldSupabaseBundle(bundlePath, env) {
  const bundle = fs.readFileSync(bundlePath);
  const missing = [
    ['EXPO_PUBLIC_SUPABASE_URL', env.EXPO_PUBLIC_SUPABASE_URL],
    ['EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY', env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY],
  ].filter(([, value]) => !value || !bundle.includes(Buffer.from(value, 'utf8'))).map(([name]) => name);
  if (missing.length) {
    throw new Error(`Owner field-test archive bundle is missing required Development configuration: ${missing.join(', ')}`);
  }
  return true;
}

export function verifyOwnerFieldWatchReceiverCommit(infoPlistPath, sourceCommit, readValue = filePath => execFileSync('/usr/libexec/PlistBuddy', ['-c', 'Print :SoulGolfNativeReceiverIntegrationCommit', filePath], { encoding: 'utf8' }).trim()) {
  if (!/^[0-9a-f]{40}$/.test(sourceCommit || '')) throw new Error('Owner field-test Watch receiver commit is invalid.');
  let actual;
  try { actual = readValue(infoPlistPath); }
  catch { throw new Error('Owner field-test Watch archive is missing its native receiver commit.'); }
  if (actual !== sourceCommit) throw new Error('Owner field-test Watch receiver commit does not match the archived source.');
  return true;
}

export function verifyLicensedWatchTransferDisabled(readValue) {
  const targets = ['iPhone', 'Watch'];
  for (const target of targets) {
    const value = readValue(target);
    if (String(value).trim().toLowerCase() === 'true' || String(value).trim().toLowerCase() === 'yes') {
      throw new Error(`Owner field-test archive unexpectedly enables licensed Watch transfer in the ${target} target.`);
    }
  }
  return true;
}

export function verifyDirectCacheWatchV3Gate(readValue, expectedEnabled) {
  const expected = expectedEnabled ? 'yes' : 'no';
  for (const target of ['iPhone', 'Watch']) {
    const value = String(readValue(target)).trim().toLowerCase();
    if (value !== expected) throw new Error(`Direct-cache V3 gate in archived ${target} target does not match the explicit Development build configuration.`);
  }
  return true;
}

export function verifyOwnerFieldV2SignerPin(appInfo, approvedPin) {
  const pins = appInfo?.SoulGolfCacheAccessSignerPins;
  if (appInfo?.SoulGolfCacheAccessSignerEnvironment !== 'development-owner-field-test' || !Array.isArray(pins) || pins.length !== 1 || pins[0]?.keyId !== approvedPin?.keyId || pins[0]?.publicKeyX963Base64 !== approvedPin?.publicKeyX963Base64) {
    throw new Error('Archived iPhone does not contain exactly the approved Development V2 cache signer pin.');
  }
  return true;
}

export function verifyOwnerFieldDirectCacheWatchBundle(bundlePath, expectedEnabled) {
  const bundle = fs.readFileSync(bundlePath);
  const marker = expectedEnabled
    ? 'soulgolf.direct-cache-watch-v3.owner-development-enabled'
    : 'soulgolf.direct-cache-watch-v3.disabled';
  if (!bundle.includes(Buffer.from('soulgolf.scorecard-watch.authorization.v3', 'utf8')) || !bundle.includes(Buffer.from(marker, 'utf8'))) {
    throw new Error('Archived JavaScript bundle is missing the V3 protocol or does not match the explicit Development V3 gate.');
  }
  return true;
}

export function verifyOwnerFieldMealRecognitionGate(appInfo, expectedEnabled) {
  const expected = expectedEnabled ? 'development-enabled' : 'disabled';
  if (appInfo?.SoulFuelMealRecognitionOwnerFieldGate !== expected) {
    throw new Error('Archived iPhone meal-recognition gate does not match the explicit owner-field Development build configuration.');
  }
  return true;
}

async function main() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const appRoot = path.resolve(here, '..');
  const envPath = path.join(appRoot, '.env.development.local');
  if (!fs.existsSync(envPath)) throw new Error('Development owner configuration file is unavailable.');
  const env = prepareOwnerFieldTestEnvironment(fs.readFileSync(envPath, 'utf8'), process.env);
  const pinPath = '/Users/bob/Library/Application Support/Soulanova/secure/soulgolf-cache-signer-dev-2026-11/native-pin.txt';
  if (!fs.existsSync(pinPath)) throw new Error('Approved Development public signer pin is unavailable. No archive command was run.');
  const pinText = fs.readFileSync(pinPath, 'utf8');
  parseApprovedDevelopmentSignerPin(pinText);
  const childArgs = process.argv.slice(2);
  if (childArgs.length === 0 || (childArgs.length === 1 && childArgs[0] === '--check')) {
    console.log(`Owner field-test configuration validated for Development (${DEV_PROJECT_REF}); values withheld.`);
    return;
  }
  if (childArgs[0] !== '--') throw new Error('Pass the archive command after --; no command was executed.');
  const [command, ...args] = childArgs.slice(1);
  if (!command) throw new Error('Archive command is missing.');
  const sourceCommit=env.SOULGOLF_NATIVE_INTEGRATION_COMMIT;
  const directCacheWatchV3Enabled = env.SOULGOLF_OWNER_FIELD_DIRECT_CACHE_V3_ENABLED === 'YES';
  const buildSettings = ownerFieldArchiveBuildSettings(command, args, pinText, env.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID, sourceCommit, {
    directCacheWatchV3: directCacheWatchV3Enabled,
    mealRecognitionEnabled: env.EXPO_PUBLIC_SOULFUEL_MEAL_SCAN_ENABLED === 'true',
  });
  const child = spawn(command, [...args, ...buildSettings], { cwd: appRoot, env, stdio: 'inherit' });
  child.on('error', error => { console.error(`Owner field-test archive command failed to start: ${error.message}`); process.exitCode = 1; });
  child.on('exit', (code, signal) => {
    if (code !== 0) {
      process.exitCode = code ?? (signal ? 1 : 0);
      return;
    }
    try {
      const archiveIndex = args.indexOf('-archivePath');
      const archivePath = archiveIndex >= 0 ? args[archiveIndex + 1] : undefined;
      if (!archivePath) throw new Error('Owner field-test archive postflight requires an explicit -archivePath.');
      verifyOwnerFieldSupabaseBundle(path.join(archivePath, 'Products/Applications/mobileapp.app/main.jsbundle'), env);
      verifyOwnerFieldWatchReceiverCommit(path.join(archivePath, 'Products/Applications/mobileapp.app/Watch/SoulwalkWatch Watch App.app/Info.plist'), sourceCommit);
      const appPlist = path.join(archivePath, 'Products/Applications/mobileapp.app/Info.plist');
      const watchPlist = path.join(archivePath, 'Products/Applications/mobileapp.app/Watch/SoulwalkWatch Watch App.app/Info.plist');
      const appInfo = JSON.parse(execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', appPlist], { encoding: 'utf8' }));
      verifyOwnerFieldMealRecognitionGate(appInfo, env.EXPO_PUBLIC_SOULFUEL_MEAL_SCAN_ENABLED === 'true');
      verifyOwnerFieldV2SignerPin(appInfo, parseApprovedDevelopmentSignerPin(pinText));
      verifyOwnerFieldDirectCacheWatchBundle(path.join(archivePath, 'Products/Applications/mobileapp.app/main.jsbundle'), directCacheWatchV3Enabled);
      verifyLicensedWatchTransferDisabled(target => execFileSync('/usr/libexec/PlistBuddy', ['-c', 'Print :SoulGolfLicensedScorecardWatchV2Enabled', target === 'iPhone' ? appPlist : watchPlist], { encoding: 'utf8' }).trim());
      verifyDirectCacheWatchV3Gate(target => execFileSync('/usr/libexec/PlistBuddy', ['-c', 'Print :SoulGolfDirectCacheWatchV3Enabled', target === 'iPhone' ? appPlist : watchPlist], { encoding: 'utf8' }).trim(), directCacheWatchV3Enabled);
      console.log('Owner field-test archive embeds the required Development Supabase configuration; values withheld.');
      console.log('Owner field-test Watch receiver commit matches the archived source.');
      console.log('Archived iPhone retains exactly the approved Development V2 signer pin.');
      console.log('Licensed Watch transfer is disabled in both archived targets.');
      console.log(`SoulFuel real photo recognition matches explicit Development build opt-in (${env.EXPO_PUBLIC_SOULFUEL_MEAL_SCAN_ENABLED === 'true' ? 'enabled' : 'disabled'}); Production builds remain fail-closed.`);
      console.log(`Direct-cache V3 gate matches explicit Development opt-in in both archived targets (${directCacheWatchV3Enabled ? 'enabled' : 'disabled'}).`);
      process.exitCode = 0;
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
