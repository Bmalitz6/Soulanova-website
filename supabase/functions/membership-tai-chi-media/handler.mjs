import {productionOrigin, requireProductionMember} from '../_shared/production-member-access.mjs';

const bucket = 'soulanova-paid-tai-chi';
const expiresIn = 120;
const error = (status, code) => respond(status, {error:{code}});

function respond(status, body) {
  return Response.json(body, {
    status,
    headers: {'cache-control':'private, no-store', 'referrer-policy':'no-referrer', 'x-content-type-options':'nosniff'}
  });
}

export function createTaiChiHandler({origin, publishableKey, serviceKey, assets, fetcher = fetch, now = Date.now}) {
  const entries = new Map(assets.map(asset => [asset.assetId, asset]));
  const ready = origin === productionOrigin && !!serviceKey && entries.size === 123 &&
    assets.every(asset => typeof asset.assetId === 'string' && ['audio', 'video'].includes(asset.kind) &&
      /^[a-f0-9]{64}$/.test(asset.sha256) && /^tai-chi-v2\/[a-f0-9]{64}\.(mp3|mp4|mov)$/.test(asset.objectKey) &&
      asset.objectKey.startsWith('tai-chi-v2/' + asset.sha256 + '.'));
  async function storage(path, init = {}) {
    return fetcher(origin + '/storage/v1' + path, {
      ...init,
      headers:{apikey:serviceKey, authorization:'Bearer ' + serviceKey, ...init.headers},
      redirect:'error',
      signal:AbortSignal.timeout(5000)
    });
  }
  return async request => {
    if (request.method !== 'POST') return error(405,'METHOD_NOT_ALLOWED');
    if (!ready) return error(503,'TAI_CHI_PRIVATE_IMPORT_REQUIRED');
    const decision = await requireProductionMember(request,{origin,publishableKey,fetcher});
    if (decision.status !== 200) return error(decision.status,decision.code);

    let body;
    try {
      const raw = await request.text();
      if (raw.length > 512) return error(400,'INVALID_REQUEST');
      body = JSON.parse(raw);
    } catch { return error(400,'INVALID_REQUEST'); }
    if (!body || Object.keys(body).length !== 2 || typeof body.assetId !== 'string' ||
        !['audio','video'].includes(body.kind)) return error(400,'INVALID_REQUEST');
    const asset = entries.get(body.assetId);
    if (!asset || asset.kind !== body.kind) return error(404,'MEDIA_NOT_FOUND');

    try {
      const bucketResponse = await storage('/bucket/' + bucket);
      if (!bucketResponse.ok) return error(503,'MEDIA_UNAVAILABLE');
      const settings = await bucketResponse.json();
      if (settings.id !== bucket || settings.public !== false) return error(503,'MEDIA_UNAVAILABLE');
      const path = '/object/sign/' + bucket + '/' + asset.objectKey;
      const signedResponse = await storage(path, {
        method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({expiresIn})
      });
      if (!signedResponse.ok) return error(503,'MEDIA_UNAVAILABLE');
      const signed = await signedResponse.json();
      const value = signed.signedURL ?? signed.signedUrl;
      if (typeof value !== 'string') return error(503,'MEDIA_UNAVAILABLE');
      const url = new URL(value.startsWith('/object/') ? '/storage/v1' + value : value, origin);
      if (url.origin !== origin || url.pathname !== '/storage/v1' + path || url.username || url.password ||
          url.hash || !url.searchParams.get('token')) return error(503,'MEDIA_UNAVAILABLE');
      return respond(200,{assetId:asset.assetId,kind:asset.kind,url:url.href,sha256:asset.sha256,
        expiresAt:new Date(now() + expiresIn * 1000).toISOString()});
    } catch {
      return error(503,'MEDIA_UNAVAILABLE');
    }
  };
}
