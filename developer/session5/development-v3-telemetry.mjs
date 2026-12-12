// Development-only privacy-safe request telemetry for enrollment and stable
// course/Watch authorization routes. Never records request bodies or headers.
import { randomBytes } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { constants } from 'node:fs';
import { lstat, mkdir, open, rename } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';

export const DEVELOPMENT_V3_TELEMETRY_SCHEMA = 'soulgolf.development-v3-request-event.v1';
export const DEVELOPMENT_V3_TELEMETRY_RETENTION_MS = 24 * 60 * 60 * 1000;
export const DEVELOPMENT_V3_TELEMETRY_MAX_BYTES = 1024 * 1024;
export const DEVELOPMENT_V3_TELEMETRY_MAX_EVENTS = 1000;
// Persist sanitized events across service restarts while keeping them inside
// the service-owned Development state directory. Never put this under /run.
export const DEVELOPMENT_V3_TELEMETRY_DIRECTORY = '/var/lib/soulgolf-dev/runtime/watch-v3-telemetry';

const ROUTES = new Set(['profile_renewal', 'profile_endpoint_migration', 'device_enrollment', 'watch_authorization',
  'course_authorization', 'course_policy', 'course_status', 'course_acquisition', 'cache_access', 'watch_rebinding', 'tls_listener',
  // These are Development member-golf V2 request boundaries. They share the
  // privacy-safe event sink, but retain distinct route identifiers so
  // discovery and acquisition can be distinguished in operational evidence.
  'member_course_discovery_v2', 'member_course_acquisition_v2']);
const STAGES = new Set([
  'none', 'request_arrival', 'tls_ingress', 'transport', 'bearer_authentication', 'authentication', 'trusted_context', 'source_validation',
  'entitlement', 'challenge', 'phone_proof', 'certificate_issuance', 'course_authorization', 'course_acquisition', 'course_status', 'cache_access', 'watch_rebinding', 'authorization', 'expiry', 'server',
]);
const OUTCOMES = new Set([
  'request_received', 'authentication_failed', 'challenge_issued', 'proof_verification_succeeded', 'proof_verification_failed',
  'authorization_succeeded', 'renewal_succeeded', 'expired', 'request_denied', 'server_error',
  'tls_handshake_succeeded', 'tls_handshake_failed', 'bearer_authentication_succeeded',
  'certificate_issuance_succeeded', 'certificate_issuance_failed', 'course_authorization_succeeded',
  'course_authorization_failed', 'course_acquisition_succeeded', 'course_acquisition_failed',
  'provider_credentials_failed','provider_authentication_started','provider_authentication_succeeded','provider_authentication_failed',
  'course_detail_request_started','course_detail_response_received','course_detail_response_validated','course_detail_request_failed',
  'source_receipt_signing_started','source_receipt_signing_succeeded','source_receipt_signing_failed',
  'cache_access_succeeded', 'cache_access_failed', 'watch_rebinding_succeeded', 'watch_rebinding_failed', 'enrollment_succeeded', 'challenge_issuance_failed',
]);
const SAFE_CODES = new Set([
  'AUTH_REQUIRED', 'AUTH_INVALID', 'NATIVE_CLIENT_REQUIRED', 'METHOD_NOT_ALLOWED', 'NOT_FOUND',
  'REQUEST_TOO_LARGE', 'INVALID_REQUEST', 'REQUEST_INVALID', 'REQUEST_JSON_INVALID', 'MIGRATION_REQUEST_VALIDATION_FAILED',
  'MIGRATION_ADAPTER_FAILURE', 'WATCH_V3_UNAVAILABLE', 'PROFILE_RENEWAL_UNAVAILABLE',
  'MEMBER_AUTHORITY_UNAVAILABLE', 'PROFILE_SIGNATURE_VERIFICATION_FAILED', 'ENROLLMENT_LOOKUP_FAILED',
  'PEER_CERTIFICATE_VERIFICATION_FAILED', 'ENROLLMENT_CHALLENGE_SIGNING_FAILED',
  'PROFILE_MIGRATION_CHALLENGE_STORE_FAILED', 'PHONE_PROOF_VALIDATION_FAILED',
  'PHONE_PROOF_SIGNATURE_VERIFICATION_FAILED', 'ENROLLMENT_PROFILE_SIGNING_FAILED',
  'PROFILE_MIGRATION_ATOMIC_COMMIT_FAILED',
  'AUTHENTICATION_REQUIRED', 'MEMBER_SESSION_INVALID', 'DEVICE_MTLS_REQUIRED', 'REQUEST_INVALID',
  'PROFILE_IDENTITY_INVALID', 'STABLE_TLS_BINDING_UNAVAILABLE', 'PROFILE_MEMBER_OR_EXPIRY_INVALID',
  'ENROLLMENT_BINDING_INVALID', 'DEVICE_ENROLLMENT_REVOKED', 'DEVICE_CERTIFICATE_REQUIRED', 'DEVICE_KEY_TYPE_INVALID',
  'DEVICE_KEY_BINDING_INVALID', 'DEVICE_CERTIFICATE_BINDING_INVALID', 'STALE_PROFILE_REVISION',
  'MIGRATION_WINDOW_EXCEEDS_ENROLLMENT', 'CHALLENGE_ID_CONFLICT', 'SIGNED_CHALLENGE_BINDING_INVALID',
  'DEVICE_PROOF_BINDING_INVALID', 'DEVICE_PROOF_SIGNATURE_INVALID', 'IMMUTABLE_IDENTITY_CHANGED',
  'CHALLENGE_REPLAY_OR_PROFILE_REVISION_CONFLICT', 'PROFILE_MIGRATION_STORE_UNAVAILABLE',
  'PROFILE_MIGRATION_STORE_RESPONSE_INVALID', 'PROFILE_MIGRATION_STORE_CONFLICT',
  'PROFILE_ENVELOPE_FORMAT_INVALID','PROFILE_ENVELOPE_SIGNATURE_INVALID',
  'PROFILE_ENVELOPE_VERIFIER_FAILURE','PROFILE_EMBEDDED_CA_MALFORMED',
  'PROFILE_EMBEDDED_CA_MISMATCH',
  'WATCH_V3_PHONE_PROOF_INVALID', 'WATCH_V3_AUTHORIZATION_EXPIRED',
  'CSR_DIGEST_INVALID', 'CSR_KEY_BINDING_INVALID', 'ENROLLMENT_ALREADY_EXISTS', 'CHALLENGE_WINDOW_UNAVAILABLE',
  'CHALLENGE_SIGNING_FAILED', 'CHALLENGE_SIGNER_PAYLOAD_MISMATCH', 'CHALLENGE_CONFLICT', 'DEVICE_PROOF_FORMAT_INVALID',
  'DEVICE_PROOF_INVALID', 'DEVICE_ENROLLMENT_POLICY_DISABLED', 'ENTITLEMENT_REQUIRED', 'ENROLLMENT_REPLAY',
  'ENROLLMENT_STALE', 'ENROLLMENT_EXPIRED', 'ENROLLMENT_CHALLENGE_MISMATCH', 'ENROLLMENT_POLICY_UNCONFIGURED',
  'ENROLLMENT_ENTITLEMENT_STALE', 'ENROLLMENT_EXPIRY_INVALID', 'ENROLLMENT_DEVICE_LIMIT', 'ENROLLMENT_CONFLICT',
  'ENROLLMENT_INVALID', 'ENROLLMENT_ARTIFACTS_INVALID', 'ENROLLMENT_PROFILE_HASH_INVALID',
  'ENROLLMENT_ARTIFACTS_SIGNATURE_INVALID', 'ENROLLMENT_ARTIFACT_ESCROW_FAILED', 'ENROLLMENT_ARTIFACT_ISSUANCE_FAILED',
  'DEVICE_ENROLLMENT_CERTIFICATE_WINDOW_UNAVAILABLE', 'DEVICE_ENROLLMENT_CSR_CONVERSION_FAILED',
  'DEVICE_ENROLLMENT_CA_SIGNING_FAILED', 'DEVICE_ENROLLMENT_ISSUED_CERTIFICATE_INVALID',
  'DEVICE_ENROLLMENT_CLIENT_CERTIFICATE_INVALID', 'DEVICE_ENROLLMENT_CLIENT_AUTH_USAGE_INVALID', 'CHALLENGE_EXPIRED',
  'DEVICE_ENROLLMENT_AUTHORITY_UNAVAILABLE','DEVICE_ENROLLMENT_AUTHORITY_RESPONSE_INVALID',
  'DEVICE_ENROLLMENT_STORE_UNAVAILABLE','DEVICE_ENROLLMENT_STORE_RESPONSE_INVALID','DEVICE_ENROLLMENT_STORE_CONFLICT',
  'COURSE_SERVICE_UNAVAILABLE','STRACKA_CREDENTIALS_UNAVAILABLE','STRACKA_CREDENTIALS_INVALID',
  'STRACKA_AUTH_TRANSPORT_FAILED','STRACKA_AUTH_REJECTED','STRACKA_AUTH_INVALID','STRACKA_COURSE_TRANSPORT_FAILED',
  'STRACKA_COURSE_REJECTED','STRACKA_COURSE_BODY_READ_FAILED','STRACKA_RESPONSE_BOUND','STRACKA_RESPONSE_INVALID',
  'STRACKA_COURSE_ID_MISMATCH','COURSE_RESPONSE_INVALID','COURSE_SOURCE_SIGNER_UNAVAILABLE',
  'COURSE_SOURCE_ECDSA_SIGNER_REQUIRED','COURSE_SOURCE_SIGNER_CERTIFICATE_MISMATCH','COURSE_SOURCE_RECEIPT_SIGN_FAILED',
  'COURSE_LEDGER_WRITE_FAILED',
]);

const stageForOutcome = new Map([
  ['tls_handshake_succeeded','tls_ingress'], ['tls_handshake_failed','tls_ingress'],
  ['bearer_authentication_succeeded','bearer_authentication'], ['authentication_failed','bearer_authentication'],
  ['challenge_issued','challenge'], ['challenge_issuance_failed','challenge'], ['proof_verification_succeeded','phone_proof'], ['proof_verification_failed','phone_proof'],
  ['certificate_issuance_succeeded','certificate_issuance'], ['certificate_issuance_failed','certificate_issuance'],
  ['course_authorization_succeeded','course_authorization'], ['course_authorization_failed','course_authorization'],
  ['watch_rebinding_succeeded','watch_rebinding'], ['watch_rebinding_failed','watch_rebinding'],
  ['course_acquisition_succeeded','course_acquisition'],['course_acquisition_failed','course_acquisition'],
  ['provider_credentials_failed','course_acquisition'],['provider_authentication_started','course_acquisition'],
  ['provider_authentication_succeeded','course_acquisition'],['provider_authentication_failed','course_acquisition'],
  ['course_detail_request_started','course_acquisition'],['course_detail_response_received','course_acquisition'],
  ['course_detail_response_validated','course_acquisition'],['course_detail_request_failed','course_acquisition'],
  ['source_receipt_signing_started','source_validation'],['source_receipt_signing_succeeded','source_validation'],
  ['source_receipt_signing_failed','source_validation'],
]);
const TLS_CORRELATION = new WeakMap();

const iso = value => new Date(value).toISOString();
const secureMode = mode => (mode & 0o077) === 0;

function classifyFailure(status, code) {
  if (status >= 500) return { outcome: 'server_error', failureStage: 'server' };
  if (status === 401 || code === 'AUTH_REQUIRED' || code === 'AUTH_INVALID') {
    return { outcome: 'authentication_failed', failureStage: 'authentication' };
  }
  if (/EXPIRED|EXPIRY/.test(code)) return { outcome: 'expired', failureStage: 'expiry' };
  if (/PHONE_(PROOF|SIGNATURE|KEY)|PROOF_/.test(code) || code === 'DEVICE_PROOF_INVALID' || code === 'DEVICE_PROOF_FORMAT_INVALID') return { outcome: 'proof_verification_failed', failureStage: 'phone_proof' };
  if (/CERTIFICATE|ARTIFACT_(ISSUANCE|INVALID)|CA_SIGNING|CSR_CONVERSION/.test(code)) return { outcome:'certificate_issuance_failed', failureStage:'certificate_issuance' };
  if (/SIGNING_FAILED|SIGNING_UNAVAILABLE|STORE_UNAVAILABLE|STORE_FAILED|LOOKUP_FAILED|AUTHORITY_UNAVAILABLE|VERIFICATION_FAILED|ATOMIC_COMMIT_FAILED|ADAPTER_FAILURE|RPC_FAILED|SERVER_FAILED/.test(code)) return { outcome: 'server_error', failureStage: 'server' };
  if (/ENTITLEMENT|PROVIDER_STATUS/.test(code)) return { outcome: 'request_denied', failureStage: 'entitlement' };
  if (/SOURCE|PROVENANCE|ACQUISITION/.test(code)) return { outcome: 'request_denied', failureStage: 'source_validation' };
  if (/TRUSTED_CONTEXT|PAIR|ROUND|SELECTION|MEMBER|DEVICE|ENROLLMENT/.test(code)) {
    return { outcome: 'request_denied', failureStage: 'trusted_context' };
  }
  if (/CHALLENGE|SEQUENCE|REPLAY/.test(code)) return { outcome: 'request_denied', failureStage: 'challenge' };
  if (['NATIVE_CLIENT_REQUIRED', 'METHOD_NOT_ALLOWED', 'NOT_FOUND', 'REQUEST_TOO_LARGE', 'INVALID_REQUEST',
      'REQUEST_INVALID','REQUEST_JSON_INVALID','MIGRATION_REQUEST_VALIDATION_FAILED'].includes(code)) {
    return { outcome: 'request_denied', failureStage: 'transport' };
  }
  return { outcome: 'request_denied', failureStage: 'authorization' };
}

function responseClassification(route, status, bodyText) {
  let schemaVersion = '';
  let errorCode = '';
  try {
    if (bodyText.length <= 65_536) {
      const body = JSON.parse(bodyText);
      if (typeof body?.schemaVersion === 'string') schemaVersion = body.schemaVersion;
      const candidate = typeof body?.code === 'string' ? body.code : body?.error;
      if (typeof candidate === 'string' && SAFE_CODES.has(candidate)) errorCode = candidate;
    }
  } catch { /* Classification is best-effort; never include body text in events. */ }

  if(route==='course_authorization')return {outcome:status>=200&&status<300?'course_authorization_succeeded':'course_authorization_failed',
    failureStage:'course_authorization',...(SAFE_CODES.has(errorCode)?{failureCode:errorCode}:{})};
  if(route==='member_course_discovery_v2')return {outcome:status>=200&&status<300?'course_authorization_succeeded':'course_authorization_failed',
    failureStage:'course_authorization',...(SAFE_CODES.has(errorCode)?{failureCode:errorCode}:{})};
  if(route==='course_policy'||route==='course_status')return {outcome:status>=200&&status<300?'authorization_succeeded':'request_denied',
    failureStage:'course_authorization'};
  if(route==='course_acquisition')return {outcome:status>=200&&status<300?'course_acquisition_succeeded':'course_acquisition_failed',
    failureStage:'course_acquisition',...(SAFE_CODES.has(errorCode)?{failureCode:errorCode}:{})};
  if(route==='member_course_acquisition_v2')return {outcome:status>=200&&status<300?'course_acquisition_succeeded':'course_acquisition_failed',
    failureStage:'course_acquisition',...(SAFE_CODES.has(errorCode)?{failureCode:errorCode}:{})};
  if(route==='cache_access')return {outcome:status>=200&&status<300?'cache_access_succeeded':'cache_access_failed',
    failureStage:'cache_access',...(SAFE_CODES.has(errorCode)?{failureCode:errorCode}:{})};
  if(route==='watch_rebinding')return {outcome:status>=200&&status<300?'watch_rebinding_succeeded':'watch_rebinding_failed',
    failureStage:'watch_rebinding',...(SAFE_CODES.has(errorCode)?{failureCode:errorCode}:{})};
  if (status >= 200 && status < 300) {
    const schemas = {
      profile_renewal: {
        challenge: 'soulgolf.device-profile.renewal-challenge-response.v3',
        success: 'soulgolf.device-profile.renewal-response.v3',
      },
      profile_endpoint_migration: {
        challenge: 'soulgolf.gps.endpoint-profile-renewal.v1.challenge-response.v1',
        success: 'soulgolf.gps.endpoint-profile-renewal.v1.response.v1',
      },
      watch_authorization: {
        challenge: 'soulgolf.scorecard-watch.authorization-challenge-response.v3',
        success: 'soulgolf.scorecard-watch.authorization-response.v3',
      },
      device_enrollment: {
        challenge: 'soulgolf.device-enrollment-v3.challenge-response.v1',
        success: 'soulgolf.device-enrollment-v3.response.v1',
      },
    }[route];
    if(!schemas)return {outcome:'authorization_succeeded',failureStage:'none'};
    if (schemaVersion === schemas.challenge) return { outcome: 'challenge_issued', failureStage: 'challenge' };
    if (schemaVersion === schemas.success) return {
      outcome: route === 'device_enrollment' ? 'enrollment_succeeded' :
        route === 'profile_renewal' || route === 'profile_endpoint_migration' ? 'renewal_succeeded' : 'authorization_succeeded',
      failureStage: 'none', proofVerified:true,
    };
  }
  if (SAFE_CODES.has(errorCode)) return { ...classifyFailure(status, errorCode), failureCode:errorCode };
  return classifyFailure(status, errorCode);
}

function validateEvent(event) {
  const keys = ['schemaVersion', 'correlationId', 'timestamp', 'route', 'phase', 'outcome', 'httpStatus', 'elapsedMs', 'failureStage'];
  const actualKeys=event&&Object.keys(event).sort();
  if (!event || (actualKeys.join(',') !== [...keys].sort().join(',') &&
      actualKeys.join(',') !== [...keys,'failureCode'].sort().join(',')) ||
      event.schemaVersion !== DEVELOPMENT_V3_TELEMETRY_SCHEMA ||
      !/^[A-Za-z0-9_-]{16}$/.test(event.correlationId || '') || !ROUTES.has(event.route) ||
      !['received', 'stage', 'completed'].includes(event.phase) || !OUTCOMES.has(event.outcome) ||
      !STAGES.has(event.failureStage) || !Number.isFinite(Date.parse(event.timestamp)) ||
      (event.phase === 'received' && (event.httpStatus !== null || event.elapsedMs !== 0)) ||
      (event.failureCode!==undefined&&!SAFE_CODES.has(event.failureCode)) ||
      (event.phase === 'stage' && event.httpStatus !== null && (!Number.isInteger(event.httpStatus) || event.httpStatus < 100 || event.httpStatus > 599)) ||
      (event.phase === 'completed' && (!Number.isInteger(event.httpStatus) || event.httpStatus < 100 || event.httpStatus > 599)) ||
      (event.phase !== 'received' && (!Number.isSafeInteger(event.elapsedMs) || event.elapsedMs < 0))) {
    throw Error('DEV_V3_TELEMETRY_EVENT_INVALID');
  }
  return event;
}

/**
 * Creates a bounded owner-only event sink and handler wrapper. The state
 * directory survives service restarts; records expire after 24h and are
 * bounded by size/count.
 */
export function createDevelopmentV3Telemetry({ directoryPath, enabled = true, now = Date.now, random = randomBytes,
  retentionMs = DEVELOPMENT_V3_TELEMETRY_RETENTION_MS, maxBytes = DEVELOPMENT_V3_TELEMETRY_MAX_BYTES,
  maxEvents = DEVELOPMENT_V3_TELEMETRY_MAX_EVENTS } = {}) {
  if (enabled !== true || !isAbsolute(directoryPath || '') || directoryPath === '/' ||
      retentionMs !== DEVELOPMENT_V3_TELEMETRY_RETENTION_MS || maxBytes !== DEVELOPMENT_V3_TELEMETRY_MAX_BYTES ||
      maxEvents !== DEVELOPMENT_V3_TELEMETRY_MAX_EVENTS || typeof now !== 'function' || typeof random !== 'function') {
    throw Error('DEV_V3_TELEMETRY_CONFIG_INVALID');
  }
  const filePath = join(directoryPath, 'v3-request-events.jsonl');
  const owner = typeof process.getuid === 'function' ? process.getuid() : undefined;
  const requestContext = new AsyncLocalStorage();
  let readyPromise;
  let writeQueue = Promise.resolve();
  let pruneTimer;
  const pendingCompletions=new Set();

  async function verifyPrivateDirectory() {
    if (!readyPromise) readyPromise = (async () => {
      await mkdir(directoryPath, { recursive: true, mode: 0o700 });
      const state = await lstat(directoryPath);
      if (state.isSymbolicLink() || !state.isDirectory() || !secureMode(state.mode) ||
          (owner !== undefined && state.uid !== owner)) throw Error('DEV_V3_TELEMETRY_DIRECTORY_UNSAFE');
    })();
    return readyPromise;
  }

  async function readExisting() {
    try {
      const handle = await open(filePath, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const stat = await handle.stat();
        if (!stat.isFile() || !secureMode(stat.mode) || (owner !== undefined && stat.uid !== owner) || stat.size > maxBytes * 2) {
          throw Error('DEV_V3_TELEMETRY_FILE_UNSAFE');
        }
        return await handle.readFile('utf8');
      } finally { await handle.close(); }
    } catch (error) {
      if (error?.code === 'ENOENT') return '';
      throw error;
    }
  }

  async function replaceContents(contents) {
    const temp = join(directoryPath, `.v3-events-${random(8).toString('hex')}.tmp`);
    const handle = await open(temp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o600);
    try { await handle.writeFile(contents, 'utf8'); await handle.sync(); }
    finally { await handle.close(); }
    await rename(temp, filePath);
  }

  async function rewriteRetained(lineToAppend = '') {
      await verifyPrivateDirectory();
      const cutoff = now() - retentionMs;
      const existing = await readExisting();
      const valid = existing.split('\n').filter(Boolean).flatMap(value => {
        try {
          const item = JSON.parse(value);
          validateEvent(item);
          const timestamp = Date.parse(item.timestamp);
          return Number.isFinite(timestamp) && timestamp >= cutoff && timestamp <= now() + 60_000 ? [`${JSON.stringify(item)}\n`] : [];
        } catch { return []; }
      });
      if (lineToAppend) valid.push(lineToAppend);
      while (valid.length > maxEvents || Buffer.byteLength(valid.join('')) > maxBytes) valid.shift();
      await replaceContents(valid.join(''));
  }

  async function ready() {
    await verifyPrivateDirectory();
    await rewriteRetained();
    if (!pruneTimer) {
      pruneTimer=setInterval(()=>{
        const operation=writeQueue.then(()=>rewriteRetained());
        writeQueue=operation.catch(()=>{});
      },60_000);
      pruneTimer.unref?.();
    }
  }

  async function writeEvent(rawEvent) {
    const event = validateEvent(rawEvent);
    const line = `${JSON.stringify(event)}\n`;
    if (Buffer.byteLength(line) > 1024) throw Error('DEV_V3_TELEMETRY_EVENT_TOO_LARGE');
    const operation=writeQueue.then(()=>rewriteRetained(line));
    writeQueue=operation.catch(()=>{});
    return operation;
  }

  function wrap(route, handler) {
    if (!ROUTES.has(route) || typeof handler !== 'function') throw Error('DEV_V3_TELEMETRY_ROUTE_INVALID');
    return async request => {
      const startedAt = now();
      const correlationId = random(12).toString('base64url');
      const base = { schemaVersion: DEVELOPMENT_V3_TELEMETRY_SCHEMA, correlationId, route };
      const emit = event => writeEvent({ ...base, timestamp: iso(now()), ...event });
      try {
        await emit({ phase: 'received', outcome: 'request_received', httpStatus: null, elapsedMs: 0, failureStage: 'request_arrival' });
      } catch {
        return new Response(JSON.stringify({ error: 'V3_TELEMETRY_UNAVAILABLE' }), {
          status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store, max-age=0' },
        });
      }
      let response;
      try { response = await handler(request); }
      catch (error) {
        // The existing Node adapter maps an uncaught route exception to 403.
        try { await emit({ phase: 'completed', outcome: 'server_error', failureStage: 'server', httpStatus: 403, elapsedMs: Math.max(0, now() - startedAt) }); }
        catch { /* Preserve the route's existing fail-closed response. */ }
        throw error;
      }
      const classified = responseClassification(route, response.status, await response.clone().text());
      const { proofVerified=false, ...completion } = classified;
      try {
        if (proofVerified) {
          await emit({ phase:'stage', outcome:'proof_verification_succeeded', failureStage:'none',
            httpStatus:response.status, elapsedMs:Math.max(0,now()-startedAt) });
        }
        await emit({ phase: 'completed', ...completion, httpStatus: response.status, elapsedMs: Math.max(0, now() - startedAt) });
      } catch {
        return new Response(JSON.stringify({ error: 'V3_TELEMETRY_UNAVAILABLE' }), {
          status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store, max-age=0' },
        });
      }
      return response;
    };
  }

  function wrapNode(route, handler, { blockOnTelemetryError = true, inspectResponseBody = true } = {}) {
    if (!ROUTES.has(route) || typeof handler !== 'function') throw Error('DEV_V3_TELEMETRY_ROUTE_INVALID');
    return async (request, response) => {
      const startedAt=now(), correlationId=TLS_CORRELATION.get(request.socket) ?? random(12).toString('base64url');
      const base={schemaVersion:DEVELOPMENT_V3_TELEMETRY_SCHEMA,correlationId,route};
      const emit=event=>writeEvent({...base,timestamp:iso(now()),...event});
      const failClosed=()=>{
        if (!response.headersSent) {
          response.writeHead(503,{'Content-Type':'application/json','Cache-Control':'private, no-store, max-age=0'});
          response.end(JSON.stringify({error:'V3_TELEMETRY_UNAVAILABLE'}));
        } else response.destroy?.();
      };
      try {
        await emit({phase:'received',outcome:'request_received',httpStatus:null,elapsedMs:0,failureStage:'request_arrival'});
      } catch { if (blockOnTelemetryError) { failClosed(); return; } }

      let status=200, bodyBytes=0;
      const chunks=[];
      const capture=value=>{
        if(!inspectResponseBody)return;
        if (value===undefined || value===null || bodyBytes>=65_536) return;
        const chunk=Buffer.isBuffer(value)?value:Buffer.from(value);
        const remain=65_536-bodyBytes, part=chunk.subarray(0,remain);
        chunks.push(part); bodyBytes+=part.length;
      };
      const originalWriteHead=response.writeHead.bind(response);
      const originalWrite=response.write?.bind(response);
      const originalEnd=response.end.bind(response);
      response.writeHead=(code,...args)=>{status=code;return originalWriteHead(code,...args);};
      if (originalWrite) response.write=(chunk,...args)=>{capture(chunk);return originalWrite(chunk,...args);};
      response.end=(chunk,...args)=>{capture(chunk);return originalEnd(chunk,...args);};
      let completionLogged=false;
      response.once?.('finish',()=>{
        if (completionLogged) return;
        completionLogged=true;
        const classified=responseClassification(route,status,Buffer.concat(chunks).toString('utf8'));
        const elapsedMs=Math.max(0,now()-startedAt);
        const operation=(async()=>{
          if (classified.proofVerified===true) await emit({phase:'stage',outcome:'proof_verification_succeeded',failureStage:'none',httpStatus:status,elapsedMs});
          const {proofVerified,...completion}=classified;
          await emit({phase:'completed',...completion,httpStatus:status,elapsedMs});
        })();
        pendingCompletions.add(operation);
        operation.then(()=>pendingCompletions.delete(operation),()=>pendingCompletions.delete(operation));
        operation.catch(()=>{});
      });
      try { return await requestContext.run({base,startedAt,emit},()=>handler(request,response)); }
      catch (error) {
        if (!completionLogged) {
          completionLogged=true;
          try { await emit({phase:'completed',outcome:'server_error',failureStage:'server',httpStatus:500,elapsedMs:Math.max(0,now()-startedAt)}); }
          catch { /* The outer Node adapter still fails closed. */ }
        }
        throw error;
      }
    };
  }

  async function recordStage(route, { outcome, failureCode, httpStatus } = {}) {
    const failureStage=stageForOutcome.get(outcome);
    if(!ROUTES.has(route)||!failureStage||!OUTCOMES.has(outcome)||
      (failureCode!==undefined&&!SAFE_CODES.has(failureCode))||
      (httpStatus!==undefined&&httpStatus!==null&&(!Number.isInteger(httpStatus)||httpStatus<100||httpStatus>599))) return false;
    const context=requestContext.getStore();
    if(!context||context.base.route!==route)return false;
    try {
      await context.emit({phase:'stage',outcome,failureStage,httpStatus:httpStatus??null,
        elapsedMs:Math.max(0,now()-context.startedAt),...(failureCode?{failureCode}:{})});
      return true;
    } catch { return false; }
  }

  async function attachTLS(server) {
    if(!server||typeof server.on!=='function')throw Error('DEV_V3_TELEMETRY_TLS_SERVER_INVALID');
    const record=(socket,outcome)=>{
      const correlationId=random(12).toString('base64url');
      if(socket&&typeof socket==='object')TLS_CORRELATION.set(socket,correlationId);
      const event={schemaVersion:DEVELOPMENT_V3_TELEMETRY_SCHEMA,correlationId,timestamp:iso(now()),
        route:'tls_listener',phase:'stage',outcome,httpStatus:null,elapsedMs:0,failureStage:'tls_ingress'};
      void writeEvent(event).catch(()=>{});
    };
    server.on('secureConnection',socket=>record(socket,'tls_handshake_succeeded'));
    server.on('tlsClientError',(_error,socket)=>record(socket,'tls_handshake_failed'));
    return true;
  }

  const flush=async()=>{while(pendingCompletions.size)await Promise.all([...pendingCompletions]);await writeQueue;};
  return Object.freeze({ ready, writeEvent, wrap, wrapNode, recordStage, attachTLS, flush,
    close:()=>{if(pruneTimer)clearInterval(pruneTimer);pruneTimer=null;}, filePath, retentionMs, maxBytes, maxEvents });
}
