import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateSourceAuthority } from './verify-authoritative-source.mjs';

const commit = 'b0a98d2b6ccb4fbe86d1b6d81888d4b78199ca18';
const policy = {
  schemaVersion: 'soulanova.source-authority-policy.v1',
  repository: 'https://github.com/Bmalitz6/Soulanova-website.git',
  channels: {
    development: { branch: 'codex/build96-consolidated-2026-12-03', reconciliationStatus: 'ready', requiredCommits: [commit], requiredFiles: [{ path: 'runtime.mjs', sha256: 'expected' }] },
    production: { branch: null, reconciliationStatus: 'blocked', requiredCommits: [], requiredFiles: [] },
  },
};
const valid = {
  policy, channel: 'development', repository: policy.repository, branch: policy.channels.development.branch,
  head: 'new-head', remoteHead: 'new-head', dirty: false,
  requiredCommitsPresent: { [commit]: true }, fileHashes: { 'runtime.mjs': 'expected' },
};

test('accepts exact clean current Development source with accepted correction and pinned runtime', () => {
  assert.deepEqual(evaluateSourceAuthority(valid), []);
});

test('external V2 TestFlight requires the same clean, published and pinned V2 source as internal testing', () => {
  const v2Rule = { ...policy.channels.development, branch: 'codex/v2-soulgolf-internal-testflight' };
  const v2Policy = { ...policy, channels: { ...policy.channels, 'v2-internal-testflight': v2Rule } };
  const external = { ...valid, policy: v2Policy, channel: 'v2-external-testflight', branch: v2Rule.branch };
  assert.deepEqual(evaluateSourceAuthority(external), []);
  assert.ok(evaluateSourceAuthority({ ...external, branch: 'main' }).includes('BRANCH_NOT_AUTHORIZED'));
  assert.ok(evaluateSourceAuthority({ ...external, head: 'old-head' }).includes('SOURCE_COMMIT_STALE_OR_UNPUSHED'));
  assert.ok(evaluateSourceAuthority({ ...external, fileHashes: {} }).includes('REQUIRED_SOURCE_MISMATCH:runtime.mjs'));
  assert.ok(evaluateSourceAuthority({ ...external, policy }).includes('CHANNEL_NOT_CONFIGURED'));
});

test('accepts the exact GitHub Actions checkout URL without the .git suffix', () => {
  assert.deepEqual(evaluateSourceAuthority({ ...valid, repository: policy.repository.slice(0, -4), eventName: 'push' }), []);
  assert.ok(evaluateSourceAuthority({ ...valid, repository: 'https://github.com/another-owner/Soulanova-website' }).includes('REPOSITORY_NOT_AUTHORIZED'));
});

test('blocks Development while its source reconciliation remains incomplete', () => {
  const blockedPolicy = { ...policy, channels: { ...policy.channels, development: { ...policy.channels.development, reconciliationStatus: 'blocked' } } };
  assert.ok(evaluateSourceAuthority({ ...valid, policy: blockedPolicy }).includes('SOURCE_RECONCILIATION_INCOMPLETE'));
});

test('keeps source provenance independent from pending runtime acceptance', () => {
  const runtimePendingPolicy = { ...policy, channels: { ...policy.channels, development: { ...policy.channels.development, runtimeAcceptanceStatus: 'blocked', runtimeBlockedReason: 'runtime receipt pending' } } };
  assert.deepEqual(evaluateSourceAuthority({ ...valid, policy: runtimePendingPolicy }), []);
});

test('rejects stale or unpushed source commit', () => {
  assert.ok(evaluateSourceAuthority({ ...valid, head: 'old-head' }).includes('SOURCE_COMMIT_STALE_OR_UNPUSHED'));
});

test('rejects non-authoritative source branch or repository', () => {
  assert.ok(evaluateSourceAuthority({ ...valid, branch: 'codex/old-build' }).includes('BRANCH_NOT_AUTHORIZED'));
  assert.ok(evaluateSourceAuthority({ ...valid, repository: 'https://example.invalid/duplicate.git' }).includes('REPOSITORY_NOT_AUTHORIZED'));
});

test('rejects dirty working tree', () => {
  assert.ok(evaluateSourceAuthority({ ...valid, dirty: true }).includes('SOURCE_TREE_DIRTY'));
});

test('rejects missing accepted correction and changed source content', () => {
  const failures = evaluateSourceAuthority({ ...valid, requiredCommitsPresent: {}, fileHashes: { 'runtime.mjs': 'wrong' } });
  assert.ok(failures.some((failure) => failure.startsWith('REQUIRED_CORRECTION_MISSING:')));
  assert.ok(failures.includes('REQUIRED_SOURCE_MISMATCH:runtime.mjs'));
});

test('fails Production closed until the authoritative Vercel release branch is verified', () => {
  assert.ok(evaluateSourceAuthority({ ...valid, channel: 'production' }).includes('CHANNEL_BRANCH_NOT_VERIFIED'));
});

test('accepts a pull request only when it targets current Development and includes the base tip', () => {
  assert.deepEqual(evaluateSourceAuthority({ ...valid, eventName: 'pull_request', baseHead: 'new-head', candidateDescendsFromBase: true }), []);
});

test('rejects a pull request based on stale Development source', () => {
  assert.ok(evaluateSourceAuthority({ ...valid, eventName: 'pull_request', baseHead: 'old-base', candidateDescendsFromBase: false }).includes('PULL_REQUEST_BASE_STALE'));
});
