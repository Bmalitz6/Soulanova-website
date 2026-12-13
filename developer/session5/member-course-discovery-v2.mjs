// Authenticated, zero-credit STRACKA identity discovery for normal member
// course selection. Discovery returns metadata only; it never requests course
// detail/GPS and never persists provider responses.
import { createHash } from 'node:crypto';
import { verifySignedMetadata } from './development-enrollment-v2.mjs';

export const MEMBER_COURSE_DISCOVERY_V2_ROUTE = '/v2/course-discovery';
export const MEMBER_COURSE_DISCOVERY_V2_SCHEMA = 'soulgolf.member-course-discovery.v2';
export const DISCOVERY_RATE_WINDOW_MS = 15_000;
export const STRACKA_SEARCH_COURSE_GROUPS = '/courses/searchCourseGroups';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ID = /^[A-Za-z0-9_-]{1,150}$/;
const SHA = /^[a-f0-9]{64}$/;
const NO_STORE = { 'Cache-Control':'private, no-store, max-age=0', Pragma:'no-cache', 'X-Content-Type-Options':'nosniff' };
const hash = value => createHash('sha256').update(value).digest('hex');
const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...keys].sort());

function text(value, max) { return typeof value === 'string' && value.trim().length > 0 && value.length <= max && !/[\u0000-\u001f]/.test(value); }
function normalized(value) {
  return String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}

export function validateMemberCourseDiscoveryQuery(input) {
  const allowed = ['name','city','regionCode','countryCode','postalCode','gpsCoordinate'];
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(k => !allowed.includes(k)) ||
      !text(input.name, 100) || typeof input.countryCode !== 'string' || !/^[A-Za-z]{2}$/.test(input.countryCode) ||
      (input.city !== undefined && !text(input.city, 100)) ||
      (input.regionCode !== undefined && !text(input.regionCode, 100)) ||
      (input.postalCode !== undefined && !text(input.postalCode, 20))) throw Error('DISCOVERY_QUERY_INVALID');
  if (input.gpsCoordinate !== undefined) {
    const p = input.gpsCoordinate;
    if (!exact(p, ['latitude','longitude']) || !Number.isFinite(p.latitude) || !Number.isFinite(p.longitude) ||
        Math.abs(p.latitude) > 90 || Math.abs(p.longitude) > 180) throw Error('DISCOVERY_COORDINATE_INVALID');
  }
  return Object.freeze({ name: input.name.trim(), ...(input.city ? { city: input.city.trim() } : {}),
    ...(input.regionCode ? { regionCode: input.regionCode.trim() } : {}), countryCode: input.countryCode.toUpperCase(),
    ...(input.postalCode ? { postalCode: input.postalCode.trim() } : {}),
    ...(input.gpsCoordinate ? { gpsCoordinate: { latitude: input.gpsCoordinate.latitude, longitude: input.gpsCoordinate.longitude } } : {}) });
}

function providerCandidates(raw) {
  const output = [], seen = new Set(); let visited = 0;
  const walk = (value, depth) => {
    if (++visited > 1500 || depth > 8 || output.length >= 25) return;
    if (Array.isArray(value)) { for (const item of value.slice(0, 100)) walk(item, depth + 1); return; }
    if (!value || typeof value !== 'object') return;
    const publicId = value.publicId ?? value.PublicId;
    const name = value.name ?? value.courseName ?? value.courseGroupName ?? value.Name;
    if (typeof publicId === 'string' && ID.test(publicId) && text(name, 160) && !seen.has(publicId)) {
      const row = { publicId, name: name.trim() };
      // Golf Intelligence's search response places locality in
      // `facility.address`; older fixtures and some provider records expose
      // these fields at the course-group root. Normalize both without
      // forwarding address text beyond the approved locality fields.
      const address = value.facility?.address ?? value.address ?? value;
      const aliases = { city: ['city','City'], regionCode: ['region','state','regionCode','State','Region','RegionCode'], countryCode: ['countryCode','country','CountryCode'], postalCode: ['postalCode','zipCode','PostalCode'] };
      for (const [target, keys] of Object.entries(aliases)) {
        const candidate = keys.map(k => address?.[k] ?? value[k]).find(v => typeof v === 'string');
        if (candidate && text(candidate, target === 'postalCode' ? 20 : 100)) row[target] = target === 'countryCode' ? candidate.toUpperCase() : candidate.trim();
      }
      // Do not forward provider coordinates or any hole/scorecard/geometry
      // fields from search responses; identity needs only name/locality.
      output.push(row); seen.add(publicId);
    }
    for (const key of ['items','results','courseGroups','courses','data']) if (Object.hasOwn(value,key)) walk(value[key],depth+1);
  };
  walk(raw,0); return output;
}

function strongMatches(query, candidates) {
  const name = normalized(query.name), city = normalized(query.city), region = normalized(query.regionCode), country = normalized(query.countryCode);
  if (!name || !city || !region) return [];
  return candidates.filter(c => normalized(c.name) === name && normalized(c.city) === city &&
    normalized(c.regionCode) === region && normalized(c.countryCode) === country &&
    (query.postalCode === undefined || (c.postalCode !== undefined && normalized(c.postalCode) === normalized(query.postalCode))));
}

export function verifyMemberCourseDiscoveryReceiptV2(envelope, { pinnedCA, memberId, publicId, now = Date.now() } = {}) {
  if (!Buffer.isBuffer(pinnedCA) || !UUID.test(memberId ?? '') || !Number.isSafeInteger(now)) throw Error('DISCOVERY_TRUST_UNAVAILABLE');
  const p = verifySignedMetadata(envelope, pinnedCA, 32768);
  const keys = ['schemaVersion','environment','projectRef','memberId','query','querySHA256','providerResponseSHA256','candidates','suggestedPublicId','issuedAt','expiresAt'];
  if (!exact(p, keys) || p.schemaVersion !== MEMBER_COURSE_DISCOVERY_V2_SCHEMA || p.environment !== 'development' ||
      p.projectRef !== 'rhkaerduobytsmezllpe' || p.memberId !== memberId || !SHA.test(p.querySHA256 ?? '') ||
      !SHA.test(p.providerResponseSHA256 ?? '') || !Array.isArray(p.candidates) || p.candidates.length > 25 ||
      !Number.isSafeInteger(p.issuedAt) || p.issuedAt > now || !Number.isSafeInteger(p.expiresAt) ||
      p.expiresAt <= now || p.expiresAt - p.issuedAt > 5 * 60_000) throw Error('DISCOVERY_RECEIPT_INVALID');
  const q = validateMemberCourseDiscoveryQuery(p.query);
  if (hash(Buffer.from(JSON.stringify(q))) !== p.querySHA256) throw Error('DISCOVERY_QUERY_DIGEST_MISMATCH');
  const seen = new Set();
  for (const c of p.candidates) {
    if (!exact(c, ['publicId','name',...(c.city !== undefined ? ['city'] : []),...(c.regionCode !== undefined ? ['regionCode'] : []),
      ...(c.countryCode !== undefined ? ['countryCode'] : []),...(c.postalCode !== undefined ? ['postalCode'] : [])]) ||
        !ID.test(c.publicId ?? '') || !text(c.name,160) ||
        (c.city !== undefined && !text(c.city,100)) ||
        (c.regionCode !== undefined && !text(c.regionCode,100)) ||
        (c.countryCode !== undefined && (typeof c.countryCode !== 'string' || !/^[A-Za-z]{2}$/.test(c.countryCode))) ||
        (c.postalCode !== undefined && !text(c.postalCode,20)) ||
        seen.has(c.publicId)) throw Error('DISCOVERY_CANDIDATE_INVALID');
    seen.add(c.publicId);
  }
  const suggestions = strongMatches(q,p.candidates);
  const expectedSuggestion = suggestions.length === 1 ? suggestions[0].publicId : null;
  if (p.suggestedPublicId !== expectedSuggestion) throw Error('DISCOVERY_MATCH_INVALID');
  if (publicId !== undefined && (!ID.test(publicId) || !seen.has(publicId))) throw Error('DISCOVERY_PUBLIC_ID_UNBOUND');
  return Object.freeze({ ...p, selectedPublicId: publicId ?? null });
}

/**
 * Required injected dependencies are server-trusted: Supabase JWT verifier,
 * authoritative membership resolver, zero-credit STRACKA search adapter,
 * atomic per-member rate reservation, and the existing Development signing CA.
 * Search adapter must make one POST /courses/searchCourseGroups call and return
 * { endpoint, requests:1, credits:0, raw }. It must never invoke detail/GPS APIs here.
 */
export function createMemberCourseDiscoveryV2Handler({ verifyMember, resolveEntitlement, searchCourseGroups, reserveSearch, signReceipt, pinnedCA, now = Date.now, onStage = () => {}, onDiagnostic = () => {} } = {}) {
  if (![verifyMember,resolveEntitlement,searchCourseGroups,reserveSearch,signReceipt,now,onStage,onDiagnostic].every(x => typeof x === 'function') || !Buffer.isBuffer(pinnedCA)) throw Error('DISCOVERY_DEPENDENCIES_REQUIRED');
  return async (req,res) => {
    const header = req.headers['x-soulgolf-discovery-attempt'];
    const attemptId = typeof header === 'string' &&
      /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(header) ? header : null;
    let stage = 'request';
    const send = (status, body, headers = {}) => {
      if (res.headersSent || res.writableEnded) return;
      if (attemptId) {
        try { onDiagnostic({ attemptId, stage, httpStatus:status, code:body.error ?? 'DISCOVERY_RESPONSE_SENT' }); }
        catch { /* Diagnostics cannot change the request outcome. */ }
      }
      res.writeHead(status, { 'Content-Type':'application/json', ...NO_STORE, ...headers });
      res.end(JSON.stringify(body));
    };
    let raw = null, rawBytes = null, searchDispatched = false;
    try {
      if (req.method !== 'POST' || req.url !== MEMBER_COURSE_DISCOVERY_V2_ROUTE) return send(404,{ error:'NOT_FOUND', providerRequests:0, paidRequestsAuthorized:0 });
      if (req.headers.origin || req.headers['sec-fetch-mode']) return send(403,{ error:'ORIGIN_NOT_ALLOWED', providerRequests:0, paidRequestsAuthorized:0 });
      stage = 'authentication';
      const auth = req.headers.authorization;
      if (typeof auth !== 'string' || auth.length > 16384 || !/^Bearer [A-Za-z0-9._~-]+$/.test(auth)) return send(401,{ error:'AUTH_REQUIRED', providerRequests:0, paidRequestsAuthorized:0 });
      const member = await verifyMember(auth.slice(7));
      if (!UUID.test(member?.id ?? '')) return send(401,{ error:'AUTH_REQUIRED', providerRequests:0, paidRequestsAuthorized:0 });
      stage = 'query';
      let body = ''; for await (const chunk of req) { body += chunk.toString('utf8'); if (Buffer.byteLength(body) > 4096) return send(413,{ error:'REQUEST_BOUND', providerRequests:0, paidRequestsAuthorized:0 }); }
      let query; try { query = validateMemberCourseDiscoveryQuery(JSON.parse(body)); } catch { return send(400,{ error:'DISCOVERY_QUERY_INVALID', providerRequests:0, paidRequestsAuthorized:0 }); } finally { body = ''; }
      const checkedAt = now();
      stage = 'entitlement';
      const entitlement = await resolveEntitlement(member.id);
      if (entitlement?.active !== true || entitlement.memberScope !== member.id || !Number.isSafeInteger(entitlement.revision) || entitlement.revision < 1 ||
          !Number.isSafeInteger(entitlement.accessUntil) || entitlement.accessUntil <= checkedAt) return send(403,{ error:'MEMBERSHIP_REQUIRED', providerRequests:0, paidRequestsAuthorized:0 });
      const querySHA256 = hash(Buffer.from(JSON.stringify(query)));
      stage = 'rate_limit';
      if (await reserveSearch({ memberId:member.id, querySHA256, at:checkedAt }) !== true) return send(429,{ error:'DISCOVERY_RATE_LIMITED', providerRequests:0, paidRequestsAuthorized:0 },
        { 'Retry-After':String(Math.max(1,Math.ceil((DISCOVERY_RATE_WINDOW_MS-checkedAt%DISCOVERY_RATE_WINDOW_MS)/1000))) });
      const providerQuery = { keywords:query.name, rows:25, offset:0,
        countryCode:query.countryCode, ...(query.regionCode ? { regionCode:query.regionCode } : {}), includeUSGACourseIds:false,
        ...(query.gpsCoordinate ? { gpsCoordinate:query.gpsCoordinate } : {}) };
      stage = 'provider_search';
      searchDispatched = true;
      onStage({ stage:'provider_search_started', providerRequests:1, paidRequestsAuthorized:0 });
      const result = await searchCourseGroups(providerQuery);
      if (!result || result.endpoint !== STRACKA_SEARCH_COURSE_GROUPS || result.requests !== 1 || result.credits !== 0 || !Object.hasOwn(result,'raw')) throw Error('DISCOVERY_ADAPTER_CONTRACT');
      raw = result.raw;
      rawBytes = Buffer.from(JSON.stringify(raw));
      if (rawBytes.length > 1_000_000) throw Error('DISCOVERY_RESPONSE_BOUND');
      const candidates = providerCandidates(raw);
      const matches = strongMatches(query,candidates);
      const payload = { schemaVersion:MEMBER_COURSE_DISCOVERY_V2_SCHEMA, environment:'development', projectRef:'rhkaerduobytsmezllpe', memberId:member.id,
        query, querySHA256, providerResponseSHA256:hash(rawBytes), candidates,
        suggestedPublicId:matches.length === 1 ? matches[0].publicId : null, issuedAt:checkedAt, expiresAt:Math.min(checkedAt+5*60_000,entitlement.accessUntil) };
      if (payload.expiresAt <= checkedAt) return send(403,{ error:'MEMBERSHIP_REQUIRED', providerRequests:0, paidRequestsAuthorized:0 });
      stage = 'signed_receipt';
      const receipt = await signReceipt(payload);
      // Verify the signer output against the configured signer before returning.
      // Never return an identity receipt unless it verifies under the same
      // configured CA that the acquisition handler pins.
      if (!receipt || typeof receipt.algorithm !== 'string' || typeof receipt.payloadBase64 !== 'string' || typeof receipt.signatureBase64 !== 'string') throw Error('DISCOVERY_SIGNER_FAILED');
      const signedPayload = verifySignedMetadata(receipt,pinnedCA,32768);
      if (JSON.stringify(signedPayload) !== JSON.stringify(payload)) throw Error('DISCOVERY_SIGNER_PAYLOAD_MISMATCH');
      onStage({ stage:'provider_search_complete', candidateCount:candidates.length, providerRequests:1, paidRequestsAuthorized:0 });
      stage = 'response';
      return send(200,{ schemaVersion:MEMBER_COURSE_DISCOVERY_V2_SCHEMA, candidates, suggestedPublicId:payload.suggestedPublicId,
        discoveryReceipt:receipt, expiresAt:payload.expiresAt, providerCredits:0, providerRequests:1, paidRequestsAuthorized:0 });
    } catch {
      try { onStage({ stage:'provider_search_failed', providerRequests:searchDispatched?1:0, paidRequestsAuthorized:0 }); } catch {}
      return send(503,{ error:'COURSE_DISCOVERY_UNAVAILABLE', providerRequests:searchDispatched?1:0, paidRequestsAuthorized:0 });
    } finally { rawBytes?.fill(0); rawBytes=null; raw = null; }
  };
}
