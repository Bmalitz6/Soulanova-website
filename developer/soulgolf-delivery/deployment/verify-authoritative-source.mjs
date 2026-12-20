#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const policyPath = resolve(here, 'source-authority-policy.json');

// Both V2 TestFlight distributions use the same reviewed source branch and
// pin set. Their bundle and export modes independently enforce data scope.
const sourceRule = (policy, channel) => policy?.channels?.[channel === 'v2-external-testflight' ? 'v2-internal-testflight' : channel];

export function evaluateSourceAuthority({ policy, channel, repository, branch, head, remoteHead, dirty, requiredCommitsPresent, fileHashes, eventName = 'local', baseHead, candidateDescendsFromBase }) {
  const failures = [];
  if (policy?.schemaVersion !== 'soulanova.source-authority-policy.v1') failures.push('POLICY_SCHEMA_INVALID');
  const expectedRepository = policy?.repository;
  const checkoutRepository = expectedRepository?.endsWith('.git') ? expectedRepository.slice(0, -4) : expectedRepository;
  if (!expectedRepository || (repository !== expectedRepository && repository !== checkoutRepository)) {
    failures.push('REPOSITORY_NOT_AUTHORIZED');
  }

  const rule = sourceRule(policy, channel);
  if (!rule) return [...failures, 'CHANNEL_NOT_CONFIGURED'];
  if (rule.reconciliationStatus !== 'ready') failures.push('SOURCE_RECONCILIATION_INCOMPLETE');
  if (!rule.branch) return [...failures, 'CHANNEL_BRANCH_NOT_VERIFIED'];
  if (branch !== rule.branch) failures.push('BRANCH_NOT_AUTHORIZED');
  if (!head || !remoteHead) failures.push('SOURCE_COMMIT_UNAVAILABLE');
  else if (eventName === 'pull_request') {
    if (!baseHead || baseHead !== remoteHead || candidateDescendsFromBase !== true) failures.push('PULL_REQUEST_BASE_STALE');
  } else if (head !== remoteHead) failures.push('SOURCE_COMMIT_STALE_OR_UNPUSHED');
  if (dirty) failures.push('SOURCE_TREE_DIRTY');

  for (const commit of rule.requiredCommits ?? []) {
    if (!requiredCommitsPresent?.[commit]) failures.push(`REQUIRED_CORRECTION_MISSING:${commit}`);
  }
  for (const entry of rule.requiredFiles ?? []) {
    if (fileHashes?.[entry.path] !== entry.sha256) failures.push(`REQUIRED_SOURCE_MISMATCH:${entry.path}`);
  }
  return failures;
}

function git(args, cwd) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (result.status !== 0) throw new Error((result.stderr || result.stdout || 'git command failed').trim());
  return result.stdout.trim();
}

async function inspect(channel) {
  const policy = JSON.parse(await readFile(policyPath, 'utf8'));
  const root = git(['rev-parse', '--show-toplevel'], process.cwd());
  const repository = git(['remote', 'get-url', 'origin'], root).replace(/\/$/, '');
  const eventName = process.env.GITHUB_EVENT_NAME || 'local';
  const branch = eventName === 'pull_request'
    ? process.env.GITHUB_BASE_REF
    : (process.env.GITHUB_REF_NAME || git(['branch', '--show-current'], root));
  const head = git(['rev-parse', 'HEAD'], root);
  const rule = sourceRule(policy, channel);
  const remoteHead = rule?.branch ? git(['rev-parse', `refs/remotes/origin/${rule.branch}`], root) : '';
  const dirty = Boolean(git(['status', '--porcelain', '--untracked-files=all'], root));
  const requiredCommitsPresent = {};
  const fileHashes = {};

  let baseHead;
  let candidateDescendsFromBase;
  if (eventName === 'pull_request') {
    baseHead = process.env.SOULANOVA_PR_BASE_SHA;
    const result = spawnSync('git', ['merge-base', '--is-ancestor', baseHead || '', 'HEAD'], { cwd: root, encoding: 'utf8' });
    candidateDescendsFromBase = result.status === 0;
  }

  for (const commit of rule?.requiredCommits ?? []) {
    const result = spawnSync('git', ['merge-base', '--is-ancestor', commit, 'HEAD'], { cwd: root, encoding: 'utf8' });
    requiredCommitsPresent[commit] = result.status === 0;
  }
  for (const entry of rule?.requiredFiles ?? []) {
    const result = spawnSync('git', ['show', `HEAD:${entry.path}`], { cwd: root, encoding: null });
    if (result.status === 0) fileHashes[entry.path] = createHash('sha256').update(result.stdout).digest('hex');
  }

  const failures = evaluateSourceAuthority({ policy, channel, repository, branch, head, remoteHead, dirty, requiredCommitsPresent, fileHashes, eventName, baseHead, candidateDescendsFromBase });
  return { valid: failures.length === 0, channel, branch, head, remoteHead: remoteHead || null, eventName, failures };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const channelArg = process.argv.find((arg) => arg.startsWith('--channel='));
  const channel = channelArg?.slice('--channel='.length);
  if (!['development', 'production', 'production-testflight', 'v2-internal-testflight', 'v2-external-testflight'].includes(channel)) {
    console.error('Usage: node verify-authoritative-source.mjs --channel=development|production|production-testflight|v2-internal-testflight|v2-external-testflight');
    process.exitCode = 2;
  } else {
    try {
      const result = await inspect(channel);
      console.log(JSON.stringify(result));
      if (!result.valid) process.exitCode = 1;
    } catch (error) {
      console.error(JSON.stringify({ valid: false, failures: ['SOURCE_INSPECTION_FAILED'], detail: error.message }));
      process.exitCode = 1;
    }
  }
}
