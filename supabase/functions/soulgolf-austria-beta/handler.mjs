import {productionOrigin, requireProductionMember} from '../_shared/production-member-access.mjs';

export const contentOrigin = 'https://rhkaerduobytsmezllpe.supabase.co';
export const bucket = 'soulgolf-austria-testflight';
const courseIdPattern = /^at:[a-z0-9][a-z0-9-]{0,99}$/;
const respond = (status, body) => Response.json(body, {
  status, headers: {'Cache-Control': 'private, no-store', Vary: 'Authorization'},
});

export function austriaCatalogStore({origin, serviceRoleKey, fetcher = fetch}) {
  return async () => {
    if (origin !== contentOrigin || !serviceRoleKey) throw Error('Austria catalog storage is unconfigured');
    const response = await fetcher(`${origin}/storage/v1/object/authenticated/${bucket}/v1.json`, {
      headers: {authorization: 'Bearer ' + serviceRoleKey, apikey: serviceRoleKey, accept: 'application/json'},
      redirect: 'error', signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw Error('Austria catalog storage unavailable');
    const raw = await response.text();
    if (raw.length > 512_000) throw Error('Austria catalog exceeds size limit');
    return JSON.parse(raw);
  };
}

export function createAustriaBetaHandler({origin, productionPublicKey, readCatalog, memberFetch = fetch}) {
  return async request => {
    if (request.method !== 'POST') return respond(405, {error: 'METHOD_NOT_ALLOWED'});
    if (origin !== contentOrigin) return respond(503, {error: 'CATALOG_UNAVAILABLE'});
    const member = await requireProductionMember(request, {
      origin: productionOrigin, publishableKey: productionPublicKey, fetcher: memberFetch,
    });
    if (member.status !== 200) return respond(member.status, {error: member.code});

    let query;
    try {
      const raw = await request.text();
      if (raw.length > 256) return respond(400, {error: 'INVALID_QUERY'});
      query = JSON.parse(raw);
    } catch {
      return respond(400, {error: 'INVALID_QUERY'});
    }
    const isList = query?.action === 'list';
    if (!isList && (query?.action !== 'scorecard' || typeof query.courseId !== 'string' ||
        !courseIdPattern.test(query.courseId))) return respond(400, {error: 'INVALID_QUERY'});

    try {
      const catalog = await readCatalog();
      if (catalog?.schemaVersion !== 1 || !Array.isArray(catalog.courses) || catalog.courses.length > 100 ||
          catalog.courses.some(row => row?.identity?.countryCode !== 'AT' ||
            typeof row.identity.id !== 'string' || !courseIdPattern.test(row.identity.id)) ||
          new Set(catalog.courses.map(row => row.identity.id)).size !== catalog.courses.length) {
        throw Error('Invalid Austria catalog');
      }
      if (isList) return respond(200, {courses: catalog.courses.map(row => row.identity)});
      const selected = catalog.courses.find(row => row.identity.id === query.courseId);
      if (!selected) return respond(404, {error: 'COURSE_MISSING'});
      const {identity, scorecard, map} = selected;
      const hasCurrentMap = query.includeMap === true && scorecard && map?.id === identity.id &&
        map.schema === 'soulgolf-austria-map-v1' && map.provider === 'GolfCore' &&
        Number.isSafeInteger(map.expiresAt) && map.expiresAt > Date.now();
      return respond(200, {identity, scorecard, ...(hasCurrentMap ? {map} : {})});
    } catch {
      return respond(503, {error: 'CATALOG_UNAVAILABLE'});
    }
  };
}
