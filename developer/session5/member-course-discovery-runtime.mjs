// Default Development composition for zero-credit STRACKA course identity
// search. Credentials and signing material stay server-side; raw provider
// results exist only for the duration of one response and are not persisted.
import { createHash } from 'node:crypto';
import { mkdir, lstat, open, readdir, unlink } from 'node:fs/promises';
import { constants } from 'node:fs';
import { isAbsolute, relative, resolve, join } from 'node:path';
import { X509Certificate } from 'node:crypto';
import { readOwnerOnly } from '../soulgolf-delivery/prepare-development-config.mjs';
import { createMemberCourseDiscoveryV2Handler, DISCOVERY_RATE_WINDOW_MS } from './member-course-discovery-v2.mjs';
import { createMemberStrackaSearchAdapter } from './member-course-stracka-search-adapter.mjs';

const sha = value => createHash('sha256').update(value).digest('hex');
const DEV_REF = 'rhkaerduobytsmezllpe';

async function ensurePrivateDirectory(directory) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const state = await lstat(directory);
  if (!state.isDirectory() || state.isSymbolicLink() || (state.mode & 0o077) !== 0 || state.uid !== process.getuid()) {
    throw Error('DISCOVERY_LEDGER_DIRECTORY_UNSAFE');
  }
}

/**
 * Cross-process, atomic, metadata-only rate reservation. A member may make at
 * most one provider search per 15-second window; records contain only member/query
 * digests and a time bucket, never a member UUID, query, response, or course.
 */
export function createAtomicMemberSearchLimiter(directory, { now = Date.now } = {}) {
  if (typeof directory !== 'string' || !isAbsolute(directory) || typeof now !== 'function') {
    throw Error('DISCOVERY_LEDGER_CONFIGURATION_INVALID');
  }
  return Object.freeze({
    durable: true,
    atomic: true,
    async reserveSearch({ memberId, querySHA256, at = now() } = {}) {
      if (typeof memberId !== 'string' || !/^[0-9a-f-]{36}$/i.test(memberId) ||
          !/^[a-f0-9]{64}$/.test(querySHA256 ?? '') || !Number.isSafeInteger(at) || at > now() + 1000) {
        throw Error('DISCOVERY_LEDGER_INPUT_INVALID');
      }
      await ensurePrivateDirectory(directory);
      const bucket = Math.floor(at / DISCOVERY_RATE_WINDOW_MS);
      const memberHash = sha(Buffer.from(memberId));
      const name = `${memberHash}.${bucket}.json`;
      const path = join(directory, name);
      let handle;
      try {
        handle = await open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
      } catch (error) {
        if (error?.code === 'EEXIST') return false;
        throw error;
      }
      try {
        await handle.writeFile(JSON.stringify({ schemaVersion: 'soulgolf.member-search-reservation.v1',
          memberSHA256: memberHash, querySHA256, bucket }) + '\n');
        await handle.sync();
      } finally { await handle.close(); }
      // Old digest-only reservations are safe to prune after one day.
      for (const entry of await readdir(directory)) {
        const match = /^([a-f0-9]{64})\.(\d+)\.json$/.exec(entry);
        if (match && Number(match[2]) < bucket - Math.ceil(86_400_000 / DISCOVERY_RATE_WINDOW_MS)) await unlink(join(directory, entry)).catch(() => {});
      }
      return true;
    },
  });
}

function privateChild(root, child) {
  const base = resolve(root), target = resolve(child), rel = relative(base, target);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) throw Error('DISCOVERY_CREDENTIAL_PATH_INVALID');
  return target;
}

/** Trusted runtime adapter used by the always-mounted Development route. */
export async function prepareMemberCourseDiscoveryV2Runtime(config, {
  verifyMember, resolveEntitlement, signMetadata, pinnedCA, telemetry = null,
  readPrivate = readOwnerOnly, fetcher = fetch, now = Date.now,
} = {}) {
  if (config?.developmentProjectRef !== DEV_REF || typeof config.directory !== 'string' ||
      typeof verifyMember !== 'function' || typeof resolveEntitlement !== 'function' ||
      typeof signMetadata !== 'function' || !Buffer.isBuffer(pinnedCA) ||
      typeof readPrivate !== 'function') throw Error('DISCOVERY_RUNTIME_TRUST_UNAVAILABLE');
  const providerDirectory = typeof config.providerDirectory === 'string' ? config.providerDirectory : join(config.directory, 'provider');
  const credentialsFile = privateChild(config.directory, join(providerDirectory, 'credentials.json'));
  const ledgerDirectory = privateChild(config.directory, join(config.directory, 'member-search-rate'));
  const adapter = createMemberStrackaSearchAdapter({
    loadCredentials: async () => {
      const bytes = await readPrivate(credentialsFile);
      let value;
      try { value = JSON.parse(Buffer.isBuffer(bytes) ? bytes.toString('utf8') : String(bytes)); }
      catch { throw Error('STRACKA_CREDENTIALS_UNAVAILABLE'); }
      if (!value || typeof value !== 'object' || Array.isArray(value) ||
          typeof value.clientId !== 'string' || typeof value.activeToken !== 'string') {
        throw Error('STRACKA_CREDENTIALS_UNAVAILABLE');
      }
      return { clientId: value.clientId, activeToken: value.activeToken };
    }, fetcher, now,
  });
  const limiter = createAtomicMemberSearchLimiter(ledgerDirectory, { now });
  const handler = createMemberCourseDiscoveryV2Handler({ verifyMember, resolveEntitlement,
    searchCourseGroups: body => adapter.searchCourseGroups(body),
    reserveSearch: input => limiter.reserveSearch(input),
    signReceipt: payload => signMetadata(payload), pinnedCA, now,
    // The Development service journal records only bounded outcome metadata
    // for requests carrying an opt-in correlation ID.
    onDiagnostic: event => console.info('soulgolf_member_discovery_v2', JSON.stringify(event)),
    onStage: event => { try { telemetry?.recordStage?.('member_course_discovery_v2', event); } catch {} },
  });
  return Object.freeze({ handler, ready: true, route: '/v2/course-discovery',
    providerRequestsOnStartup: 0, paidProviderRequestsOnStartup: 0,
    rateReservation: 'atomic-member-15-second-digest-only', signingCA: new X509Certificate(pinnedCA).fingerprint256 });
}
