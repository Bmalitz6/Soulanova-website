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
  const result = await fetch(golfbertOrigin+path+(query?'?'+query:''),{
    headers:{'x-amz-date':date,'x-api-key':keys.api,Authorization:
      `AWS4-HMAC-SHA256 Credential=${keys.access}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`},
    redirect:'error',signal:AbortSignal.timeout(8000),
  });
  if(!result.ok)throw new Error('Golfbert unavailable');
  return result.json();
}

type RawPoint = {lat?:number; long?:number};
function point(raw: RawPoint | undefined) {
  if(typeof raw?.lat!=='number'||typeof raw.long!=='number'||!Number.isFinite(raw.lat)||
    !Number.isFinite(raw.long)||Math.abs(raw.lat)>85||Math.abs(raw.long)>180) return null;
  return {latitude:raw.lat,longitude:raw.long};
}

type SearchRecord = {
  id?: number; name?: string;
  address?: { city?: string; state?: string; zip?: string };
};
type ScorecardRow = { color: string; holenumber: number; par: number; length: number; handicap: number };
function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0,max) : '';
}
const identity = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g,'');
const courseWords = (value: string): string[] => value.toLowerCase().replace(/['’]/g,'').match(/[a-z0-9]+/g) ?? [];
const searchWords = (value: string) => courseWords(value).filter(word=>!['of','the','town','golf','course','club','country'].includes(word));
const queryFor = (name: string) => `limit=20&name=${encodeURIComponent(name)
  .replace(/[!'()*]/g,char=>'%'+char.charCodeAt(0).toString(16).toUpperCase())}`;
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
  const serviceRole=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if(Deno.env.get('SUPABASE_URL')!==development||!anon||!api||!access||!secret||!serviceRole)
    return respond(503,{error:'PREVIEW_UNAVAILABLE'});
  const authorization=request.headers.get('Authorization');
  if(!authorization?.startsWith('Bearer '))return respond(401,{error:'SIGN_IN_REQUIRED'});
  try {
    const auth=await fetch(development+'/auth/v1/user',{headers:{authorization,apikey:anon},redirect:'error',signal:AbortSignal.timeout(5000)});
    if(!auth.ok)return respond(401,{error:'SIGN_IN_REQUIRED'});
    const member=await auth.json();
    if(member.is_anonymous||typeof member.id!=='string'||
       !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(member.id))
      return respond(401,{error:'SIGN_IN_REQUIRED'});
    const membership=await fetch(development+'/rest/v1/rpc/soulgolf_watch_member_has_access',{
      method:'POST',headers:{apikey:serviceRole,Authorization:'Bearer '+serviceRole,'Content-Type':'application/json'},
      body:JSON.stringify({p_member_id:member.id,p_now:new Date().toISOString()}),
      redirect:'error',signal:AbortSignal.timeout(5000),
    });
    if(!membership.ok)return respond(503,{error:'MEMBERSHIP_UNAVAILABLE'});
    if(await membership.json()!==true)return respond(403,{error:'GOLF_ACCESS_REQUIRED'});
    const raw=await request.text();
    if(raw.length>256)return respond(400,{error:'INVALID_REQUEST'});
    let body;
    try {body=JSON.parse(raw);} catch {return respond(400,{error:'INVALID_REQUEST'});}
    const keys={api,access,secret};
    if(body?.action==='search') {
      const name=text(body.name,100);
      if(!identity(name)||name.length<3)return respond(400,{error:'INVALID_SEARCH'});
      const words=searchWords(name);
      const collect=(result:{resources?:SearchRecord[]})=>(Array.isArray(result.resources)?result.resources:[]).flatMap(item=>{
        const label=text(item?.name,120);
        const labelWords=courseWords(label);
        const matches=identity(label).includes(identity(name))||words.length>0&&words.every(word=>labelWords.includes(word));
        return typeof item?.id==='number'&&Number.isSafeInteger(item.id)&&item.id>0&&matches
          ? [{id:item.id,label,city:text(item.address?.city,80),state:text(item.address?.state,40),zip:text(item.address?.zip,12)}] : [];
      });
      const simplified=words.join(' ');
      const distinctiveWord=[...words].reverse().find(word=>word.length>=4);
      const queries=[...new Set([name,simplified,distinctiveWord].filter((query):query is string=>!!query&&query.length>=3))];
      let matches:ReturnType<typeof collect>=[];
      for(const query of queries){
        matches=collect(await golfbert('/v1/courses/',keys,queryFor(query)));
        if(matches.length)break;
      }
      return respond(200,{courses:[...new Map(matches.map(match=>[match.id,match])).values()].slice(0,20)});
    }
    const id=body?.courseId,number=body?.hole;
    if(!Number.isSafeInteger(id)||id<1||id>2147483647||
       (number!==undefined&&(!Number.isInteger(number)||number<1||number>18)))
      return respond(400,{error:'INVALID_COURSE_OR_HOLE'});
    const legacy=courses.get(id);
    const teeName=body.teeName===undefined?legacy?.tee:text(body.teeName,40);
    if(number===undefined) {
      const result=await golfbert(`/v1/courses/${id}/scorecard/`,keys);
      const cards=completeTeeCards(result,id);
      if(body.action==='tees')return respond(200,{courseId:`golfbert-preview-${id}`,cards});
      const card=cards.find(candidate=>candidate.teeName===teeName);
      if(!card||!card.courseName)return respond(502,{error:'INCOMPLETE_SCORECARD'});
      return respond(200,{...card,courseName:legacy?.name??card.courseName});
    }
    if(!teeName)return respond(400,{error:'INVALID_TEE'});
    const result=await golfbert(`/v1/courses/${id}/holes/`,keys);
    const matchingHoles=(Array.isArray(result.resources)?result.resources:[])
      .filter((h:{number:number;courseid:number})=>h.number===number&&h.courseid===id);
    const hole=matchingHoles.length===1?matchingHoles[0]:undefined;
    if(!hole||!Number.isSafeInteger(hole.id)||hole.id<=0)return respond(404,{error:'HOLE_UNAVAILABLE'});
    const tee=point(hole.vectors?.find((v:{type:string})=>v.type===teeName));
    const green=point(hole.flagcoords);
    if(!tee||!green)return respond(502,{error:'INCOMPLETE_HOLE'});
    const geometry=await golfbert(`/v1/holes/${hole.id}/polygons/`,keys);
    const surfaces=(geometry.resources??[]).flatMap((row:{holeid:number;surfacetype:string;polygon:RawPoint[]})=>{
      if(row.holeid!==hole.id||!['Green','Fairway','Sand','Water'].includes(row.surfacetype)||
        !Array.isArray(row.polygon)||row.polygon.length<3||row.polygon.length>2048)return [];
      const points=row.polygon.map(point);
      return points.every(p=>p&&Math.abs(p.latitude-tee.latitude)<.03&&Math.abs(p.longitude-tee.longitude)<.03)
        ? [{kind:row.surfacetype,points}] : [];
    });
    if(!surfaces.some((s:{kind:string})=>s.kind==='Green'))return respond(502,{error:'INCOMPLETE_HOLE'});
    return respond(200,{courseId:`golfbert-preview-${id}`,hole:number,teeName,tee,green,surfaces});
  } catch {
    return respond(503,{error:'PREVIEW_UNAVAILABLE'});
  }
});
