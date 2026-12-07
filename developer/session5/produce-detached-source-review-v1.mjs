import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { lstatSync, readdirSync, readFileSync, readlinkSync, realpathSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  canonicalDetachedReviewJSON,
  DETACHED_SOURCE_REVIEW_SCHEMA,
  DETACHED_SOURCE_REVIEW_PURPOSE,
} from './detached-source-review-v1.mjs';

const SHA256 = /^[a-f0-9]{64}$/;
const GIT_OBJECT = /^[a-f0-9]{40}$/;
const NON_AUTHORIZATIONS = Object.freeze({
  acquisitionCapabilityIssued: false,
  providerSpendingAuthorized: false,
  providerRequestAuthorized: false,
  listenerStartAuthorized: false,
  watchTransferAuthorized: false,
  deploymentAuthorized: false,
  productionChangeAuthorized: false,
});

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const utf8Compare = (a, b) => Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
const check = (condition, code) => { if (!condition) throw new Error(code); };

function command(commandName, args, runner = execFileSync) {
  return runner(commandName, args, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function sourceFileHash(repoRoot, sourceCommit, sourcePath, runner = execFileSync) {
  check(typeof sourcePath === 'string' && sourcePath.length > 0 && sourcePath.length <= 512 &&
    !sourcePath.startsWith('/') && !sourcePath.split('/').some(part => !part || part === '.' || part === '..'),
  'REVIEW_SOURCE_PATH_INVALID');
  let bytes;
  try { bytes = runner('git', ['-C', repoRoot, 'show', `${sourceCommit}:${sourcePath}`], { encoding: null, maxBuffer: 8 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch { throw new Error('REVIEW_SOURCE_FILE_MISSING'); }
  check(Buffer.isBuffer(bytes) && bytes.length > 0, 'REVIEW_SOURCE_FILE_MISSING');
  return Object.freeze({ path: sourcePath, sha256: sha256(bytes) });
}

function archiveEntries(archivePath) {
  const root = realpathSync(archivePath);
  const entries = [];
  const visit = absolute => {
    const stat = lstatSync(absolute);
    const path = relative(root, absolute).split(sep).join('/');
    if (!path) {
      for (const name of readdirSync(absolute).sort(utf8Compare)) visit(join(absolute, name));
      return;
    }
    check(!path.startsWith('../') && !path.startsWith('/') && !path.split('/').includes('..'), 'REVIEW_ARCHIVE_PATH_INVALID');
    const mode = stat.mode & 0o777;
    if (stat.isDirectory()) {
      entries.push({ path, type: 'directory', mode });
      for (const name of readdirSync(absolute).sort(utf8Compare)) visit(join(absolute, name));
    } else if (stat.isFile()) {
      const bytes = readFileSync(absolute);
      entries.push({ path, type: 'file', mode, size: bytes.length, sha256: sha256(bytes) });
    } else if (stat.isSymbolicLink()) {
      entries.push({ path, type: 'symlink', mode, target: readlinkTarget(absolute) });
    } else {
      throw new Error('REVIEW_ARCHIVE_SPECIAL_FILE_REJECTED');
    }
  };
  visit(root);
  entries.sort((a, b) => utf8Compare(a.path, b.path));
  return entries;
}

function readlinkTarget(path) {
  // Read target text without following the link.
  return readlinkSync(path);
}

/** Future archive-tree recipe v1: SHA-256 over canonical JSON of sorted entries.
 * Include relative path, entry type, POSIX permission bits, file size/content
 * SHA-256, or symlink target. Directory entries are included. Ignore mtimes,
 * ownership, ACLs, and extended attributes. */
export function hashReviewArchiveTreeV1(archivePath) {
  const entries = archiveEntries(archivePath);
  return Object.freeze({
    archiveTreeSHA256: sha256(canonicalDetachedReviewJSON(entries)),
    entries,
    entryCount: entries.length,
  });
}

function readBundleInfo(bundlePath, runner) {
  const bytes = command('plutil', ['-convert', 'json', '-o', '-', join(bundlePath, 'Info.plist')], runner);
  const info = JSON.parse(bytes);
  check(typeof info.CFBundleIdentifier === 'string' && typeof info.CFBundleVersion === 'string' &&
    typeof info.CFBundleShortVersionString === 'string', 'REVIEW_ARCHIVE_BUNDLE_INFO_INVALID');
  const build = Number(info.CFBundleVersion);
  check(Number.isSafeInteger(build) && build > 0, 'REVIEW_ARCHIVE_BUILD_INVALID');
  return { bundleId: info.CFBundleIdentifier, version: info.CFBundleShortVersionString, build };
}

function codesignTeam(bundlePath, runner) {
  const output = String(runner('codesign', ['-d', '--entitlements', ':-', bundlePath], {
    encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
  }));
  const match = output.match(/<key>com\.apple\.developer\.team-identifier<\/key>\s*<string>([A-Z0-9]{10})<\/string>/);
  check(match, 'REVIEW_ARCHIVE_TEAM_MISSING');
  return match[1];
}

/** Produce the exact v1 signed payload from a pinned Git commit and an archive.
 * It emits only source digests/identity metadata and grants no authority. */
export function produceDetachedSourceReviewPayload({ repoRoot, sourceCommit, archivePath, featureManifestPath,
  reviewedSourcePaths, limitations = [], reviewedAt = Date.now(), reviewStatus, runner = execFileSync }) {
  check(GIT_OBJECT.test(sourceCommit ?? '') && Array.isArray(reviewedSourcePaths) && reviewedSourcePaths.length > 0,
    'REVIEW_SOURCE_INPUT_INVALID');
  check(Number.isSafeInteger(reviewedAt) && reviewedAt >= 0, 'REVIEW_TIMESTAMP_INVALID');
  const realRepo = realpathSync(repoRoot), realArchive = realpathSync(archivePath), realManifest = realpathSync(featureManifestPath);
  let resolvedCommit;
  try { resolvedCommit = command('git', ['-C', realRepo, 'rev-parse', `${sourceCommit}^{commit}`], runner); }
  catch { throw new Error('REVIEW_SOURCE_COMMIT_INVALID'); }
  check(resolvedCommit === sourceCommit, 'REVIEW_SOURCE_COMMIT_INVALID');
  const gitTree = command('git', ['-C', realRepo, 'rev-parse', `${sourceCommit}^{tree}`], runner);
  check(GIT_OBJECT.test(gitTree), 'REVIEW_SOURCE_TREE_INVALID');
  const reviewedFiles = [...new Set(reviewedSourcePaths)].sort(utf8Compare)
    .map(path => sourceFileHash(realRepo, sourceCommit, path, runner));
  check(reviewedFiles.length === reviewedSourcePaths.length, 'REVIEW_SOURCE_ALLOWLIST_DUPLICATE');

  const manifestBytes = readFileSync(realManifest);
  const featureManifest = JSON.parse(manifestBytes.toString('utf8'));
  check(featureManifest.sourceCommit === sourceCommit, 'REVIEW_MANIFEST_SOURCE_COMMIT_MISMATCH');
  const appRoot = join(realArchive, 'Products', 'Applications');
  const appPath = join(appRoot, 'mobileapp.app');
  const watchPath = join(appPath, 'Watch', 'SoulwalkWatch Watch App.app');
  const app = readBundleInfo(appPath, runner), watch = readBundleInfo(watchPath, runner);
  check(Number.isSafeInteger(featureManifest.buildNumber) && featureManifest.buildNumber === app.build,
    'REVIEW_MANIFEST_BUILD_MISMATCH');
  check(featureManifest.app?.bundleId === app.bundleId && String(featureManifest.app?.build) === String(app.build),
    'REVIEW_MANIFEST_APP_BINDING_MISMATCH');
  check(featureManifest.watch?.bundleId === watch.bundleId && String(featureManifest.watch?.build) === String(watch.build),
    'REVIEW_MANIFEST_WATCH_BINDING_MISMATCH');
  const hermesSHA256 = sha256(readFileSync(join(appPath, 'main.jsbundle')));
  check(featureManifest.javascriptBundle?.sha256 === hermesSHA256, 'REVIEW_HERMES_HASH_MISMATCH');
  const teamIdentifier = codesignTeam(appPath, runner);
  check(codesignTeam(watchPath, runner) === teamIdentifier, 'REVIEW_ARCHIVE_TEAM_MISMATCH');
  command('codesign', ['--verify', '--deep', '--strict', appPath], runner);
  command('codesign', ['--verify', '--deep', '--strict', watchPath], runner);
  const tree = hashReviewArchiveTreeV1(realArchive);
  const archive = {
    archiveTreeSHA256: tree.archiveTreeSHA256,
    featureManifestSHA256: sha256(manifestBytes),
    hermesSHA256,
    appBundleId: app.bundleId,
    appBuild: app.build,
    watchBundleId: watch.bundleId,
    watchBuild: watch.build,
    teamIdentifier,
  };
  const limits = [...limitations];
  const payload = {
    schemaVersion: DETACHED_SOURCE_REVIEW_SCHEMA,
    purpose: DETACHED_SOURCE_REVIEW_PURPOSE,
    reviewedAt,
    reviewStatus: reviewStatus ?? (limits.length ? 'PASS_STATIC_REVIEW_WITH_LIMITS' : 'PASS_STATIC_REVIEW'),
    sourceTree: { sourceCommit, gitTree },
    archive,
    reviewedFiles,
    limitations: limits,
    nonAuthorizations: { ...NON_AUTHORIZATIONS },
  };
  const canonicalBytes = canonicalDetachedReviewJSON(payload);
  return Object.freeze({
    payload: Object.freeze(payload),
    canonicalBytes,
    payloadSHA256: sha256(canonicalBytes),
    archiveTreeEntryCount: tree.entryCount,
    archiveTreeAlgorithm: 'canonical-archive-entry-list-v1',
  });
}

export function writeCanonicalReviewPayload(path, canonicalBytes) {
  check(Buffer.isBuffer(canonicalBytes) && canonicalBytes.length > 0, 'REVIEW_PAYLOAD_BYTES_INVALID');
  writeFileSync(path, canonicalBytes, { flag: 'wx', mode: 0o600 });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [repoRoot, sourceCommit, archivePath, featureManifestPath, sourceAllowlistPath, limitationsPath, outputPath] = process.argv.slice(2);
  if (!repoRoot || !sourceCommit || !archivePath || !featureManifestPath || !sourceAllowlistPath || !limitationsPath || !outputPath || process.argv.length !== 9) {
    console.error('Usage: node developer/session5/produce-detached-source-review-v1.mjs <repo-root> <source-commit> <archive.xcarchive> <feature-manifest.json> <source-allowlist.json> <limitations.json> <output.canonical.json>');
    process.exitCode = 2;
  } else {
    try {
      const allowlist = JSON.parse(readFileSync(sourceAllowlistPath, 'utf8'));
      const limitations = limitationsPath && limitationsPath.endsWith('.json') ? JSON.parse(readFileSync(limitationsPath, 'utf8')) : [];
      const result = produceDetachedSourceReviewPayload({ repoRoot, sourceCommit, archivePath, featureManifestPath,
        reviewedSourcePaths: allowlist, limitations });
      writeCanonicalReviewPayload(outputPath, result.canonicalBytes);
      console.log(JSON.stringify({ outputPath, payloadSHA256: result.payloadSHA256,
        sourceCommit, gitTree: result.payload.sourceTree.gitTree, reviewedFiles: result.payload.reviewedFiles.length,
        archiveTreeSHA256: result.payload.archive.archiveTreeSHA256, archiveTreeEntryCount: result.archiveTreeEntryCount,
        archiveTreeAlgorithm: result.archiveTreeAlgorithm, providerRequestAuthorized: false,
        providerSpendingAuthorized: false, acquisitionCapabilityIssued: false, watchTransferAuthorized: false }));
    } catch (error) {
      console.error(`Native review payload production failed: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
