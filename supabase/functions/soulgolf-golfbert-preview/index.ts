import {productionOrigin, requireProductionMember} from '../_shared/production-member-access.mjs';

const development = 'https://rhkaerduobytsmezllpe.supabase.co';
const golfbertOrigin = 'https://api.golfbert.com';
const courses = new Map([
  [13491, {name:'Blue Hill · Pines/Woodland', tee:'White', count:18}],
  [13422, {name:'Stony Ford Golf Course', tee:'White', count:18}],
  [14267, {name:"Scott's Corners Golf Course", tee:'Blue', alternateTee:'Black', count:9}],
]);

const respond = (status: number, body: unknown) =>
  Response.json(body, {status, headers:{'Cache-Control':'private, no-store'}});
const encoder = new TextEncoder();
const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), byte=>byte.toString(16).padStart(2,'0')).join('');
const hash = async (value: string) => hex(await crypto.subtle.digest('SHA-256',encoder.encode(value)));
async function sign(key: BufferSource, value: string) {
  const imported = await crypto.subtle.importKey('raw',key,{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return crypto.subtle.sign('HMAC',imported,encoder.encode(value));
}

type Credentials = {api: string; access: string; secret: string};
class GolfbertHttpError extends Error {
  constructor(readonly status: number) { super('Golfbert request failed'); }
}
function diagnostic(stage: string, outcome: string, countOrStatus?: number) {
  console.info(JSON.stringify({component:'soulgolf-golfbert-preview',stage,outcome,countOrStatus}));
}
const pacingKey = 'soulanova:golfbert:global:pacing';
const acquireSlot = `if redis.call('SET', KEYS[1], '1', 'NX', 'PX', ARGV[1]) then return 0 end
return math.max(1, redis.call('PTTL', KEYS[1]))`;
const extendCooldown = `if redis.call('PTTL', KEYS[1]) < tonumber(ARGV[1]) then
  redis.call('SET', KEYS[1], '1', 'PX', ARGV[1])
end
return 1`;

class GolfbertRateLimited extends Error {
  constructor(readonly retrySeconds: number) { super('Golfbert rate limited'); }
}

async function pacingCommand(script: string, milliseconds: number): Promise<number> {
  const url = new URL(Deno.env.get('UPSTASH_REDIS_REST_URL') || '');
  const token = Deno.env.get('UPSTASH_REDIS_REST_TOKEN');
  if (url.protocol !== 'https:' || url.href !== url.origin + '/' || !token) {
    throw Error('Golfbert pacing unavailable');
  }
  const response = await fetch(url.origin, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(['EVAL', script, '1', pacingKey, String(milliseconds)]),
    redirect: 'error',
    signal: AbortSignal.timeout(2000),
  });
  if (!response.ok) throw Error('Golfbert pacing unavailable');
  const { result } = await response.json();
  if (!Number.isSafeInteger(result) || result < 0) throw Error('Golfbert pacing unavailable');
  return result;
}

async function waitForGolfbertSlot() {
  const deadline = Date.now() + 4000;
  while (true) {
    const wait = await pacingCommand(acquireSlot, 1100);
    if (wait === 0) return;
    if (Date.now() + wait > deadline) throw new GolfbertRateLimited(Math.ceil(wait / 1000));
    await new Promise(resolve => setTimeout(resolve, wait + 25));
  }
}

function providerRetrySeconds(header: string | null) {
  if (!header) return 60;
  const seconds = /^\d+$/.test(header) ? Number(header) : Math.ceil((Date.parse(header) - Date.now()) / 1000);
  return Number.isFinite(seconds) ? Math.max(1, Math.min(seconds, 30 * 86400)) : 60;
}

async function golfbert(path: string, keys: Credentials, query = '') {
  const date = new Date().toISOString().replace(/[:-]|\.\d{3}/g,'');
  const day = date.slice(0,8);
  const scope = `${day}/us-east-1/execute-api/aws4_request`;
  const signedHeaders = 'host;x-amz-date;x-api-key';
  const canonical = ['GET',path,query,`host:api.golfbert.com\nx-amz-date:${date}\nx-api-key:${keys.api}\n`,
    signedHeaders,await hash('')].join('\n');
  const signingKey = await sign(await sign(await sign(await sign(encoder.encode('AWS4'+keys.secret),day),
    'us-east-1'),'execute-api'),'aws4_request');
  const signature = hex(await sign(signingKey,`AWS4-HMAC-SHA256\n${date}\n${scope}\n${await hash(canonical)}`));
  await waitForGolfbertSlot();
  const result = await fetch(golfbertOrigin+path+(query?'?'+query:''),{
    headers:{'x-amz-date':date,'x-api-key':keys.api,Authorization:
      `AWS4-HMAC-SHA256 Credential=${keys.access}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`},
    redirect:'error',signal:AbortSignal.timeout(8000),
  });
  if (result.status === 429) {
    const retrySeconds = providerRetrySeconds(result.headers.get('Retry-After'));
    try { await pacingCommand(extendCooldown, retrySeconds * 1000); }
    catch { diagnostic('pacing', 'cooldown_unavailable'); }
    diagnostic('provider', 'rate_limited', 429);
    throw new GolfbertRateLimited(retrySeconds);
  }
  if(!result.ok)throw new GolfbertHttpError(result.status);
  return result.json();
}

type RawPoint = {lat?:number; long?:number};
function point(raw: RawPoint | undefined) {
  if(typeof raw?.lat!=='number'||typeof raw.long!=='number'||!Number.isFinite(raw.lat)||
    !Number.isFinite(raw.long)||Math.abs(raw.lat)>85||Math.abs(raw.long)>180) return null;
  return {latitude:raw.lat,longitude:raw.long};
}

type ProviderHole = {
  id: number;
  number: number;
  courseid: number;
  flagcoords?: RawPoint;
  vectors?: (RawPoint & { type?: string })[];
};

function mapAnchor(hole: ProviderHole | null | undefined, courseId: number) {
  if (hole?.courseid !== courseId || !Number.isSafeInteger(hole.id) || hole.id < 1 ||
      !Number.isInteger(hole.number) || hole.number < 1 || hole.number > 18) return null;
  const green = point(hole.flagcoords);
  if (!green) return null;
  return (Array.isArray(hole.vectors) ? hole.vectors : []).map(point).find(vector =>
    vector && Math.abs(vector.latitude - green.latitude) < .03 &&
    Math.abs(vector.longitude - green.longitude) < .03 &&
    (vector.latitude !== green.latitude || vector.longitude !== green.longitude)) ?? null;
}

function uniqueHole(holes: ProviderHole[], courseId: number, number: number) {
  const matches = holes.filter(hole => hole.number === number && hole.courseid === courseId);
  const hole = matches.length === 1 ? matches[0] : undefined;
  return hole && Number.isSafeInteger(hole.id) && hole.id > 0 ? hole : undefined;
}

async function holeMap(hole: ProviderHole, courseId: number, keys: Credentials, teeName?: string) {
  const tee = teeName === undefined ? mapAnchor(hole, courseId) : point(hole.vectors?.find(vector => vector.type === teeName));
  const green = point(hole.flagcoords);
  if (!tee || !green) return null;
  const geometry = await golfbert(`/v1/holes/${hole.id}/polygons/`, keys);
  const surfaces = (Array.isArray(geometry.resources) ? geometry.resources : [])
    .flatMap((row: {holeid:number;surfacetype:string;polygon:RawPoint[]}) => {
      if (row.holeid !== hole.id || !['Green','Fairway','Sand','Water'].includes(row.surfacetype) ||
        !Array.isArray(row.polygon) || row.polygon.length < 3 || row.polygon.length > 2048) return [];
      const points = row.polygon.map(point);
      return points.every(p => p && Math.abs(p.latitude-tee.latitude)<.03 && Math.abs(p.longitude-tee.longitude)<.03)
        ? [{kind:row.surfacetype,points}] : [];
    });
  if (!surfaces.some((surface: {kind:string}) => surface.kind === 'Green')) return null;
  return {courseId:`golfbert-preview-${courseId}`,hole:hole.number,teeName,tee,green,surfaces};
}

type SearchRecord = {
  id?: number; name?: string; coordinates?: RawPoint;
  address?: { city?: string; state?: string; zip?: string; country?: string };
};
type ScorecardRow = { color: string; holenumber: number; par: number; length: number; handicap: number };
function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0,max) : '';
}
const identity = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g,'');
const courseWords = (value: string): string[] => value.toLowerCase().replace(/['’]/g,'').match(/[a-z0-9]+/g) ?? [];
const searchWords = (value: string) => courseWords(value).filter(word=>!['at','of','the','town','golf','course','club','country'].includes(word));
const queryFor = (params: Record<string,string>) => Object.entries({limit:'20',...params})
  .sort(([left],[right])=>left<right?-1:left>right?1:0)
  .map(([key,value])=>key+'='+encodeURIComponent(value)
    .replace(/[!'()*]/g,char=>'%'+char.charCodeAt(0).toString(16).toUpperCase())).join('&');
function completeTeeCards(result: { courseid?:number; coursename?:string; holeteeboxes?:ScorecardRow[] }, id: number) {
  if (result.courseid !== id || !Array.isArray(result.holeteeboxes)) return [];
  const grouped = new Map<string,ScorecardRow[]>();
  for (const row of result.holeteeboxes) {
    const tee = text(row?.color,40);
    if (!tee) continue;
    const rows = grouped.get(tee) ?? [];
    rows.push(row);
    grouped.set(tee,rows);
  }
  return [...grouped].flatMap(([teeName,rows]) => {
    const holes = rows.map(row=>({ number:row.holenumber,par:row.par,yards:row.length,strokeIndex:row.handicap }))
      .sort((a,b)=>a.number-b.number);
    if (![9,18].includes(holes.length) || holes.some((hole,index)=>hole.number!==index+1||
      !Number.isInteger(hole.par)||hole.par<3||hole.par>6||!Number.isInteger(hole.yards)||hole.yards<1||hole.yards>1500))
      return [];
    return [{courseId:`golfbert-preview-${id}`,courseName:text(result.coursename,120),teeName,holes}];
  });
}

Deno.serve(async request=>{
  if(request.method!=='POST')return respond(405,{error:'METHOD_NOT_ALLOWED'});
  const anon=Deno.env.get('SUPABASE_ANON_KEY');
  const api=Deno.env.get('GOLFBERT_API_KEY'),access=Deno.env.get('GOLFBERT_ACCESS_KEY'),secret=Deno.env.get('GOLFBERT_SECRET_KEY');
  const origin=Deno.env.get('SUPABASE_URL');
  const production=origin===productionOrigin;
  if(!anon||!api||!access||!secret||(!production&&origin!==development)) {
    diagnostic('configuration','unavailable');
    return respond(503,{error:'PREVIEW_UNAVAILABLE'});
  }
  const authorization=request.headers.get('Authorization');
  if(!authorization?.startsWith('Bearer '))return respond(401,{error:'SIGN_IN_REQUIRED'});
  let stage='authentication';
  try {
    if(production) {
      const member = await requireProductionMember(request, {origin, publishableKey:anon});
      if(member.status!==200)return respond(member.status,{error:member.code});
    } else {
      const serviceRole=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
      if(!serviceRole) {
        diagnostic('configuration','unavailable');
        return respond(503,{error:'PREVIEW_UNAVAILABLE'});
      }
      const auth=await fetch(development+'/auth/v1/user',{headers:{authorization,apikey:anon},redirect:'error',signal:AbortSignal.timeout(5000)});
      if(!auth.ok)return respond(401,{error:'SIGN_IN_REQUIRED'});
      const member=await auth.json();
      if(member.is_anonymous||typeof member.id!=='string'||
         !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(member.id))
        return respond(401,{error:'SIGN_IN_REQUIRED'});
      stage='membership';
      const membership=await fetch(development+'/rest/v1/rpc/soulgolf_watch_member_has_access',{
        method:'POST',headers:{apikey:serviceRole,Authorization:'Bearer '+serviceRole,'Content-Type':'application/json'},
        body:JSON.stringify({p_member_id:member.id,p_now:new Date().toISOString()}),
        redirect:'error',signal:AbortSignal.timeout(5000),
      });
      if(!membership.ok) {
        diagnostic(stage,'http_error',membership.status);
        return respond(503,{error:'MEMBERSHIP_UNAVAILABLE'});
      }
      if(await membership.json()!==true)return respond(403,{error:'GOLF_ACCESS_REQUIRED'});
    }
    stage='request';
    const raw=await request.text();
    if(raw.length>512)return respond(400,{error:'INVALID_REQUEST'});
    let body;
    try {body=JSON.parse(raw);} catch {return respond(400,{error:'INVALID_REQUEST'});}
    const keys={api,access,secret};
    if(body?.action==='search') {
      stage='provider_search';
      const name=text(body.name,100);
      const city = text(body.city,80);
      const state = text(body.state,2).toUpperCase();
      const near = body.near ? point({lat:body.near.latitude,long:body.near.longitude}) : null;
      if ((name && (!identity(name)||name.length<3)) || (body.near && !near) ||
          (state && !/^[A-Z]{2}$/.test(state)) || (!name && !city && !state && !near)) {
        return respond(400,{error:'INVALID_SEARCH'});
      }
      const filters: Record<string,string> = {};
      if(city) filters.city=city;
      if(state) filters.state=state;
      if(near){filters.lat=String(near.latitude);filters.long=String(near.longitude);}
      const words=searchWords(name);
      const collect=(result:{resources?:SearchRecord[]})=>(Array.isArray(result.resources)?result.resources:[]).flatMap(item=>{
        const label=text(item?.name,120);
        const labelWords=courseWords(label);
        const matches=!!label&&(!name||identity(label).includes(identity(name))||words.length>0&&words.every(word=>labelWords.includes(word)));
        return typeof item?.id==='number'&&Number.isSafeInteger(item.id)&&item.id>0&&matches
          ? [{id:item.id,label,city:text(item.address?.city,80),state:text(item.address?.state,40),zip:text(item.address?.zip,12),location:point(item.coordinates)??undefined}] : [];
      });
      const simplified=words.join(' ');
      const distinctiveWord=[...words].reverse().find(word=>word.length>=4);
      const queries=[...new Set([name,simplified,distinctiveWord].filter((query):query is string=>!!query&&query.length>=3))];
      let matches:ReturnType<typeof collect>=[];
      for(const query of name?queries:['']){
        matches=collect(await golfbert('/v1/courses/',keys,queryFor(query ? {...filters,name:query} : filters)));
        if(matches.length)break;
      }
      const courses=[...new Map(matches.map(match=>[match.id,match])).values()].slice(0,20);
      diagnostic(stage,'matched_candidates',courses.length);
      return respond(200,{courses});
    }
    const id=body?.courseId,number=body?.hole;
    if(!Number.isSafeInteger(id)||id<1||id>2147483647||
       (number!==undefined&&(!Number.isInteger(number)||number<1||number>18)))
      return respond(400,{error:'INVALID_COURSE_OR_HOLE'});
    const legacy=courses.get(id);
    const teeName=body.teeName===undefined?legacy?.tee:text(body.teeName,40);
    if (body.action === 'mapped-holes' && number === undefined) {
      stage = 'provider_hole_index';
      const result = await golfbert('/v1/courses/' + id + '/holes/', keys);
      const holes: number[] = (Array.isArray(result.resources) ? result.resources : [])
        .filter((hole: ProviderHole) => mapAnchor(hole, id) && point(hole.flagcoords))
        .map((hole: ProviderHole) => hole.number);
      return respond(200, { courseId: 'golfbert-preview-' + id, holes: [...new Set(holes)].sort((a, b) => a - b), supportsMapBatch: true });
    }
    if (body.action === 'mapped-hole-previews' && number === undefined) {
      const requested = body.holes;
      if (!Array.isArray(requested) || requested.length < 1 || requested.length > 3 ||
        new Set(requested).size !== requested.length ||
        requested.some(hole => !Number.isInteger(hole) || hole < 1 || hole > 18)) {
        return respond(400, {error:'INVALID_COURSE_OR_HOLE'});
      }
      stage = 'provider_hole_previews';
      const result = await golfbert(`/v1/courses/${id}/holes/`, keys);
      const holes: ProviderHole[] = Array.isArray(result.resources) ? result.resources : [];
      const previews = [];
      for (const holeNumber of requested) {
        const hole = uniqueHole(holes, id, holeNumber);
        try {
          previews.push({number:holeNumber, map:hole ? await holeMap(hole, id, keys) : null});
        } catch (error) {
          // Keep completed maps if a later request hits the provider cooldown.
          if (!(error instanceof GolfbertRateLimited) || !previews.length) throw error;
          break;
        }
      }
      return respond(200, {courseId:`golfbert-preview-${id}`,previews});
    }
    if(number===undefined) {
      stage='provider_scorecard';
      const result=await golfbert(`/v1/courses/${id}/scorecard/`,keys);
      const cards=completeTeeCards(result,id);
      if(body.action==='tees') {
        diagnostic(stage,'usable_tee_cards',cards.length);
        return respond(200,{courseId:`golfbert-preview-${id}`,cards});
      }
      const card=cards.find(candidate=>candidate.teeName===teeName);
      if(!card||!card.courseName)return respond(502,{error:'INCOMPLETE_SCORECARD'});
      return respond(200,{...card,courseName:legacy?.name??card.courseName});
    }
    const mapOnly = body.action === 'hole-map';
    if(!teeName && !mapOnly)return respond(400,{error:'INVALID_TEE'});
    const result=await golfbert(`/v1/courses/${id}/holes/`,keys);
    const holes: ProviderHole[] = Array.isArray(result.resources) ? result.resources : [];
    const hole = uniqueHole(holes, id, number);
    if (!hole) return respond(404, {error:'HOLE_UNAVAILABLE'});
    const map = await holeMap(hole, id, keys, mapOnly ? undefined : teeName);
    return map ? respond(200, map) : respond(502, {error:'INCOMPLETE_HOLE'});
  } catch (error) {
    if (error instanceof GolfbertRateLimited) {
      return Response.json({error:'GOLFBERT_RATE_LIMITED'}, {
        status:429, headers:{'Cache-Control':'private, no-store','Retry-After':String(error.retrySeconds)},
      });
    }
    if(error instanceof GolfbertHttpError) diagnostic(stage,'provider_http_error',error.status);
    else diagnostic(stage,error instanceof DOMException && error.name==='TimeoutError'?'timeout':'request_failed');
    return respond(503,{error:'PREVIEW_UNAVAILABLE'});
  }
});
