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
async function golfbert(path: string, keys: Credentials) {
  const date = new Date().toISOString().replace(/[:-]|\.\d{3}/g,'');
  const day = date.slice(0,8);
  const scope = `${day}/us-east-1/execute-api/aws4_request`;
  const signedHeaders = 'host;x-amz-date;x-api-key';
  const canonical = ['GET',path,'',`host:api.golfbert.com\nx-amz-date:${date}\nx-api-key:${keys.api}\n`,
    signedHeaders,await hash('')].join('\n');
  const signingKey = await sign(await sign(await sign(await sign(encoder.encode('AWS4'+keys.secret),day),
    'us-east-1'),'execute-api'),'aws4_request');
  const signature = hex(await sign(signingKey,`AWS4-HMAC-SHA256\n${date}\n${scope}\n${await hash(canonical)}`));
  const result = await fetch(golfbertOrigin+path,{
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

Deno.serve(async request=>{
  if(request.method!=='POST')return respond(405,{error:'METHOD_NOT_ALLOWED'});
  const anon=Deno.env.get('SUPABASE_ANON_KEY');
  const api=Deno.env.get('GOLFBERT_API_KEY'),access=Deno.env.get('GOLFBERT_ACCESS_KEY'),secret=Deno.env.get('GOLFBERT_SECRET_KEY');
  const testers=new Set((Deno.env.get('GOLFBERT_PREVIEW_MEMBER_IDS')??'').split(',').map(id=>id.trim()).filter(Boolean));
  if(Deno.env.get('SUPABASE_URL')!==development||!anon||!api||!access||!secret||!testers.size)
    return respond(503,{error:'PREVIEW_UNAVAILABLE'});
  const authorization=request.headers.get('Authorization');
  if(!authorization?.startsWith('Bearer '))return respond(401,{error:'SIGN_IN_REQUIRED'});
  try {
    const auth=await fetch(development+'/auth/v1/user',{headers:{authorization,apikey:anon},signal:AbortSignal.timeout(5000)});
    if(!auth.ok)return respond(401,{error:'SIGN_IN_REQUIRED'});
    const member=await auth.json();
    if(member.is_anonymous||!testers.has(member.id))return respond(403,{error:'PREVIEW_NOT_ENABLED'});
    const raw=await request.text();
    if(raw.length>256)return respond(400,{error:'INVALID_REQUEST'});
    let body;
    try {body=JSON.parse(raw);} catch {return respond(400,{error:'INVALID_REQUEST'});}
    const id=body?.courseId,number=body?.hole;
    const course=courses.get(id);
    if(!course||(number!==undefined&&(!Number.isInteger(number)||number<1||number>course.count)))
      return respond(400,{error:'INVALID_COURSE_OR_HOLE'});
    const teeName=body.teeName===undefined?course.tee:body.teeName;
    if(teeName!==course.tee&&(!('alternateTee' in course)||teeName!==course.alternateTee))
      return respond(400,{error:'INVALID_TEE'});
    const keys={api,access,secret};
    if(number===undefined) {
      const result=await golfbert(`/v1/courses/${id}/scorecard/`,keys);
      const holes=(result.holeteeboxes??[])
        .filter((row:{color:string})=>row.color===teeName)
        .map((row:{holenumber:number;par:number;length:number;handicap:number})=>
          ({number:row.holenumber,par:row.par,yards:row.length,strokeIndex:row.handicap}))
        .sort((a:{number:number},b:{number:number})=>a.number-b.number);
      if(result.courseid!==id||holes.length!==course.count||holes.some((h:{number:number;par:number;yards:number},i:number)=>
        h.number!==i+1||!Number.isInteger(h.par)||h.par<3||h.par>6||!Number.isInteger(h.yards)||h.yards<1||h.yards>1500))
        return respond(502,{error:'INCOMPLETE_SCORECARD'});
      return respond(200,{courseId:`golfbert-preview-${id}`,courseName:course.name,teeName,holes});
    }
    const result=await golfbert(`/v1/courses/${id}/holes/`,keys);
    const hole=(result.resources??[]).find((h:{number:number;courseid:number})=>h.number===number&&h.courseid===id);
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
