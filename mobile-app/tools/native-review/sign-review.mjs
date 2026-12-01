#!/usr/bin/env node
import { Buffer } from 'node:buffer';
import { createHash, createPrivateKey, X509Certificate } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { canonicalReviewJSON, signDevelopmentReview, verifyDevelopmentReview, REVIEW_SIGNER_CERT_SHA256 } from './contract.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..', '..');
const privateKeyPath = join(process.env.HOME ?? '', 'Library/Application Support/Soulanova/DevelopmentReviewSigning/native-review-identity.p8.enc');
const certificatePath = join(here, 'trust/dev-review-signer.pem');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function run(command, args) {
  return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}
function git(args) {
  return execFileSync('git', ['-C', repoRoot, ...args], { maxBuffer: 8 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}
function requireMatch(condition, code) { if (!condition) throw new Error(code); }
function bundleInfo(path) {
  return {
    bundleId: run('/usr/libexec/PlistBuddy', ['-c', 'Print CFBundleIdentifier', `${path}/Info.plist`]),
    version: run('/usr/libexec/PlistBuddy', ['-c', 'Print CFBundleShortVersionString', `${path}/Info.plist`]),
    build: Number(run('/usr/libexec/PlistBuddy', ['-c', 'Print CFBundleVersion', `${path}/Info.plist`])),
  };
}

export async function signNativeReview({ payloadPath, archivePath, featureManifestPath, signaturePath }) {
  const payloadBytes = await readFile(payloadPath);
  const payload = JSON.parse(payloadBytes.toString('utf8'));
  requireMatch(canonicalReviewJSON(payload).equals(payloadBytes), 'REVIEW_PAYLOAD_NOT_CANONICAL');
  const sourceCommit = payload.sourceTree?.sourceCommit;
  requireMatch(git(['rev-parse', `${sourceCommit}^{commit}`]).toString().trim() === sourceCommit, 'REVIEW_SOURCE_COMMIT_NOT_FOUND');
  requireMatch(git(['rev-parse', `${sourceCommit}^{tree}`]).toString().trim() === payload.sourceTree.gitTree, 'REVIEW_SOURCE_TREE_MISMATCH');
  for (const entry of payload.reviewedFiles) {
    const bytes = git(['show', `${sourceCommit}:${entry.path}`]);
    requireMatch(sha256(bytes) === entry.sha256, 'REVIEW_SOURCE_FILE_HASH_MISMATCH');
  }

  const featureManifestBytes = await readFile(featureManifestPath);
  const featureManifest = JSON.parse(featureManifestBytes.toString('utf8'));
  requireMatch(sha256(featureManifestBytes) === payload.archive.featureManifestSHA256, 'REVIEW_FEATURE_MANIFEST_HASH_MISMATCH');
  requireMatch(featureManifest.sourceCommit === sourceCommit && featureManifest.buildNumber === payload.archive.appBuild,
    'REVIEW_MANIFEST_SOURCE_BUILD_MISMATCH');
  const appPath = join(archivePath, 'Products/Applications/mobileapp.app');
  const watchPath = join(appPath, 'Watch/SoulwalkWatch Watch App.app');
  const app = bundleInfo(appPath), watch = bundleInfo(watchPath);
  requireMatch(app.bundleId === payload.archive.appBundleId && app.build === payload.archive.appBuild, 'REVIEW_ARCHIVED_IPHONE_BINDING_MISMATCH');
  requireMatch(watch.bundleId === payload.archive.watchBundleId && watch.build === payload.archive.watchBuild, 'REVIEW_ARCHIVED_WATCH_BINDING_MISMATCH');
  requireMatch(sha256(await readFile(join(appPath, 'main.jsbundle'))) === payload.archive.hermesSHA256 &&
    payload.archive.hermesSHA256 === featureManifest.javascriptBundle.sha256, 'REVIEW_HERMES_HASH_MISMATCH');
  run('codesign', ['--verify', '--deep', '--strict', appPath]);
  run('codesign', ['--verify', '--deep', '--strict', watchPath]);

  const certificate = new X509Certificate(await readFile(certificatePath));
  requireMatch(sha256(certificate.raw) === REVIEW_SIGNER_CERT_SHA256, 'REVIEW_SIGNER_CERT_PIN_MISMATCH');
  const password = execFileSync('swift', [join(here, 'read-keychain-secret.swift')], { encoding: null, stdio: ['ignore', 'pipe', 'pipe'] });
  const privateKey = createPrivateKey({ key: await readFile(privateKeyPath), passphrase: password });
  const { envelope } = signDevelopmentReview(payload, privateKey, certificate.raw);
  const verified = verifyDevelopmentReview(payloadBytes, envelope);
  requireMatch(verified.sourceTree.sourceCommit === sourceCommit, 'REVIEW_SELF_VERIFY_FAILED');
  const signatureBytes = Buffer.from(JSON.stringify(envelope, null, 2) + '\n');
  await mkdir(dirname(signaturePath), { recursive: true, mode: 0o700 });
  await writeFile(signaturePath, signatureBytes, { flag: 'wx', mode: 0o600 });
  return { signaturePath, payloadSHA256: envelope.payloadSHA256, signatureEnvelopeSHA256: sha256(signatureBytes),
    signerCertificateSHA256: REVIEW_SIGNER_CERT_SHA256, sourceCommit, sourceTree: payload.sourceTree.gitTree,
    reviewedFiles: payload.reviewedFiles.length, archiveAppBuild: app.build, archiveWatchBuild: watch.build,
    providerRequestAuthorized: false, providerSpendingAuthorized: false, acquisitionCapabilityIssued: false,
    watchTransferAuthorized: false, productionChangeAuthorized: false };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [payloadPath, archivePath, featureManifestPath, signaturePath] = process.argv.slice(2);
  if (!payloadPath || !archivePath || !featureManifestPath || !signaturePath || process.argv.length !== 6) {
    console.error('Usage: node tools/native-review/sign-review.mjs <canonical-review.json> <archive.xcarchive> <feature-manifest.json> <signature-envelope.json>');
    process.exitCode = 2;
  } else {
    signNativeReview({ payloadPath, archivePath, featureManifestPath, signaturePath })
      .then(result => console.log(JSON.stringify(result, null, 2)))
      .catch(error => { console.error(`Development review signing failed: ${error.message}`); process.exitCode = 1; });
  }
}
