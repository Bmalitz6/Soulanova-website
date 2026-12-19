import nodemailer from 'npm:nodemailer@7.0.11';
import {categories,statuses,maxRequestBytes,supportError,isSupportUuid,supportText,submission,supportMail,supportEmail} from '../_shared/support-center.mjs';

const env=(name:string)=>Deno.env.get(name)||'';
const base=env('SUPABASE_URL').replace(/\/$/,'');
const production='https://dscbavbnlubfmfhudqwy.supabase.co';
const development='https://rhkaerduobytsmezllpe.supabase.co';
const publicKey=env('SUPABASE_PUBLISHABLE_KEY')||env('SUPABASE_ANON_KEY');
const serverKey=env('SUPABASE_SECRET_KEY')||env('SUPABASE_SERVICE_ROLE_KEY');
const mailPassword=base===production?env('SUPPORT_MAIL_PASSWORD'):'';
const workerKey=env('SUPPORT_MAIL_WORKER_KEY');
const origins=new Set(base===production?['https://www.soulanova.com','https://soulanova.com']:[]);
for(const value of env('SUPPORT_ALLOWED_ORIGINS').split(',').map(x=>x.trim()).filter(Boolean)){
 try{const origin=new URL(value);if(origin.origin===value&&(origin.protocol==='https:'||(base===development&&['localhost','127.0.0.1'].includes(origin.hostname))))origins.add(value);}catch{/* Ignore invalid configuration. */}
}
const responseHeaders=(origin:string|null)=>({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',...(origin&&origins.has(origin)?{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Vary':'Origin'}:{})});
const respond=(status:number,value:unknown,origin:string|null)=>new Response(JSON.stringify(value),{status,headers:{...responseHeaders(origin),'Content-Type':'application/json; charset=utf-8'}});

const databaseErrors:Record<string,number>={SUPPORT_INVALID:400,SUPPORT_FORBIDDEN:403,SUPPORT_NOT_FOUND:404,SUPPORT_CONFLICT:409,SUPPORT_RATE_LIMIT:429};
async function rpc(name:string,body:Record<string,unknown>){
 const res=await fetch(`${base}/rest/v1/rpc/soulanova_support_${name}`,{method:'POST',headers:{apikey:serverKey,'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
 if(!res.ok){const error=await res.json().catch(()=>({}));const status=databaseErrors[error.message];throw supportError(status||503,status?error.message:'SUPPORT_UNAVAILABLE');}
 return await res.json();
}
type User={id:string;email:string;email_confirmed_at?:string;confirmed_at?:string;is_anonymous?:boolean};
async function readUser(request:Request,required:boolean):Promise<User|null>{
 const authorization=request.headers.get('authorization');
 if(!authorization){if(required)throw supportError(401,'SUPPORT_SIGN_IN');return null;}
 if(!/^Bearer [A-Za-z0-9._~-]{20,}$/.test(authorization))throw supportError(401,'SUPPORT_SIGN_IN');
 const auth=await fetch(base+'/auth/v1/user',{headers:{apikey:publicKey,Authorization:authorization},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)});
 if(!auth.ok)throw supportError(auth.status>=500?503:401,auth.status>=500?'SUPPORT_UNAVAILABLE':'SUPPORT_SIGN_IN');
 const user=await auth.json() as User;
 if(!isSupportUuid(user.id)||user.is_anonymous||!user.email||!(user.email_confirmed_at||user.confirmed_at))throw supportError(401,'SUPPORT_SIGN_IN');
 return user;
}
async function checkAdmin(user:User){
 const query=new URLSearchParams({member_id:'eq.'+user.id,role_key:'eq.platform_admin',revoked_at:'is.null',select:'member_id',limit:'2'});
 const res=await fetch(base+'/rest/v1/membership_admin_roles?'+query,{headers:{apikey:serverKey},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6000)});
 if(!res.ok)throw supportError(503,'SUPPORT_UNAVAILABLE');
 const roles=await res.json();if(!Array.isArray(roles)||roles.length!==1||roles[0].member_id!==user.id)throw supportError(403,'SUPPORT_FORBIDDEN');
}
async function jsonBody(request:Request,max=maxRequestBytes){
 const declared=Number(request.headers.get('content-length')||'0');
 if(!Number.isFinite(declared)||declared>max||!request.body)throw supportError(413,'SUPPORT_UPLOAD_TOO_LARGE');
 const reader=request.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw supportError(413,'SUPPORT_UPLOAD_TOO_LARGE');}chunks.push(value);}}
 finally{reader.releaseLock();}
 const data=new Uint8Array(size);let offset=0;for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.byteLength;}
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data));}catch{throw supportError(400,'SUPPORT_INVALID');}
}
async function rateKey(request:Request,email:string){
 // A short-lived digest supplements per-address and global transactional limits.
 const address=request.headers.get('cf-connecting-ip')||request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()||email;
 const input=new Date().toISOString().slice(0,10)+'|'+address.slice(0,120);
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input))),x=>x.toString(16).padStart(2,'0')).join('');
}
function mailTransport(){
 return nodemailer.createTransport({host:'mail.privateemail.com',port:465,secure:true,
  auth:{user:supportEmail,pass:mailPassword},connectionTimeout:5000,greetingTimeout:5000,socketTimeout:10000,tls:{minVersion:'TLSv1.2'}});
}
async function verifyMail(){
 if(!mailPassword)return {configured:false,authenticated:false};
 const transport=mailTransport();
 try{await transport.verify();return {configured:true,authenticated:true};}
 catch{console.info(JSON.stringify({event:'support_mail',status:'connection_unavailable'}));return {configured:true,authenticated:false};}
 finally{transport.close();}
}
async function drain(ticketId:string|null){
 if(!mailPassword)return {configured:false,sent:0};
 const jobs=await rpc('queue',{p_id:ticketId});
 if(!Array.isArray(jobs)||!jobs.length)return {configured:true,sent:0};
 const transport=mailTransport();
 let sent=0;
 try{
  for(const job of jobs){
   let delivered=false;
   try{await transport.sendMail(supportMail(job));delivered=true;sent++;}
   catch{console.info(JSON.stringify({event:'support_mail',status:'retry_pending',kind:job.kind}));}
   try{await rpc('finish_mail',{p_id:job.id,p_lease:job.lease,p_sent:delivered});}catch{console.info(JSON.stringify({event:'support_mail',status:'record_pending'}));}
  }
 }finally{transport.close();}
 return {configured:true,sent};
}
function sendInBackground(id:string){
 if(!mailPassword)return;
 const task=drain(id).catch(()=>console.info(JSON.stringify({event:'support_mail',status:'retry_pending'})));
 const runtime=(globalThis as typeof globalThis&{EdgeRuntime?:{waitUntil:(p:Promise<unknown>)=>void}}).EdgeRuntime;
 if(runtime)runtime.waitUntil(task);else void task;
}
function requireId(value:unknown){if(!isSupportUuid(value))throw supportError(400,'SUPPORT_INVALID');return value as string;}
function offsetValue(value:string|null){const n=Number(value||'0');if(!Number.isSafeInteger(n)||n<0||n>100000)throw supportError(400,'SUPPORT_INVALID');return n;}

Deno.serve(async request=>{
 const origin=request.headers.get('origin');
 if(origin&&!origins.has(origin))return respond(403,{error:{code:'SUPPORT_ORIGIN'}},null);
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers:responseHeaders(origin)});
 if(![production,development].includes(base)||!publicKey||!serverKey)return respond(503,{error:{code:'SUPPORT_UNAVAILABLE'}},origin);
 try{
  const url=new URL(request.url),action=url.searchParams.get('action')||'list';
  if(request.method==='POST'&&action==='drain'){
   if(!workerKey||request.headers.get('x-soulanova-support-worker')!==workerKey)throw supportError(403,'SUPPORT_FORBIDDEN');
   return respond(200,await drain(null),origin);
  }
  if(request.method==='POST'&&action==='submit'){
   const user=await readUser(request,false),input=submission(await jsonBody(request),user);
   const ticket=await rpc('submit',{...input,p_rate_key:await rateKey(request,input.p_email)});
   sendInBackground(ticket.id);
   return respond(200,{ticket},origin);
  }
  const user=(await readUser(request,true))!;
  const admin=url.searchParams.get('admin')==='1';
  if(admin)await checkAdmin(user);
  if(request.method==='GET'&&action==='access'){
   if(!admin)throw supportError(403,'SUPPORT_FORBIDDEN');
   return respond(200,{admin:true,mailConfigured:Boolean(mailPassword)},origin);
  }
  if(request.method==='GET'&&action==='mail-check'){
   if(!admin)throw supportError(403,'SUPPORT_FORBIDDEN');
   return respond(200,await verifyMail(),origin);
  }
  if(request.method==='GET'&&action==='list'){
   const status=url.searchParams.get('status'),category=url.searchParams.get('category'),search=url.searchParams.get('q');
   if((status&&!statuses.includes(status))||(category&&!categories.includes(category))||((search?.length??0)>120))throw supportError(400,'SUPPORT_INVALID');
   return respond(200,await rpc('list',{p_actor:user.id,p_admin:admin,p_status:status||null,p_category:category||null,p_search:search||null,p_offset:offsetValue(url.searchParams.get('offset'))}),origin);
  }
  if(request.method==='GET'&&action==='detail')return respond(200,{ticket:await rpc('detail',{p_actor:user.id,p_admin:admin,p_id:requireId(url.searchParams.get('id'))})},origin);
  if(request.method==='GET'&&action==='attachment'){
   const ordinal=Number(url.searchParams.get('ordinal'));if(!Number.isInteger(ordinal)||ordinal<1||ordinal>3)throw supportError(400,'SUPPORT_INVALID');
   const result=await rpc('attachment',{p_actor:user.id,p_admin:admin,p_id:requireId(url.searchParams.get('id')),p_ordinal:ordinal});
   const raw=atob(result.data),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
   return new Response(bytes,{status:200,headers:{...responseHeaders(origin),'Content-Type':result.mime,'Content-Disposition':'inline'}});
  }
  if(request.method==='POST'&&action==='reply'){
   const body=await jsonBody(request,16000),id=requireId(body.id);
   const ticket=await rpc('reply',{p_actor:user.id,p_admin:admin,p_id:id,p_message_id:requireId(body.messageId),p_body:supportText(body.body,1,4000)});
   sendInBackground(id);return respond(200,{ticket},origin);
  }
  if(request.method==='POST'&&action==='status'){
   if(!admin)throw supportError(403,'SUPPORT_FORBIDDEN');const body=await jsonBody(request,4000),id=requireId(body.id);
   if(!statuses.includes(body.status)||!Number.isSafeInteger(body.version)||body.version<1)throw supportError(400,'SUPPORT_INVALID');
   const ticket=await rpc('update',{p_actor:user.id,p_id:id,p_status:body.status,p_version:body.version});
   sendInBackground(id);return respond(200,{ticket},origin);
  }
  if(request.method==='POST'&&action==='retry-mail'){
   if(!admin)throw supportError(403,'SUPPORT_FORBIDDEN');const body=await jsonBody(request,4000),id=requireId(body.id);
   if(!mailPassword)throw supportError(503,'SUPPORT_MAIL_UNAVAILABLE');
   const ticket=await rpc('retry_mail',{p_actor:user.id,p_id:id});sendInBackground(id);return respond(200,{ticket},origin);
  }
  return respond(405,{error:{code:'SUPPORT_INVALID'}},origin);
 }catch(error){
  const failure=error as {status?:number;code?:string};
  const status=Number.isInteger(failure.status)&&failure.status!>=400&&failure.status!<=599?failure.status!:503;
  const code=typeof failure.code==='string'&&/^SUPPORT_[A-Z_]+$/.test(failure.code)?failure.code:'SUPPORT_UNAVAILABLE';
  console.info(JSON.stringify({event:'support_center',status,code}));return respond(status,{error:{code}},origin);
 }
});
