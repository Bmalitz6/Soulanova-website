// Node-only developer adapter. Never import this directory from mobile source.
import {mkdir,readFile,open,lstat,appendFile} from 'node:fs/promises';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {serverPersistenceBlocked} from './cache-architecture.mjs';
export const privateDirectory=join(homedir(),'Library','Application Support','SoulGolf Build10');
const host='https://api.golfintelligence.com';
export async function privateJSON(path){
 const stat=await lstat(path); if(!stat.isFile()||stat.isSymbolicLink()||(stat.mode&0o077))throw new Error('Private file must be a regular owner-only file');
 return JSON.parse(await readFile(path,'utf8'));
}
export function verifiedIdentity(x){
 return x&&typeof x.publicId==='string'&&/^[A-Za-z0-9_-]{1,150}$/.test(x.publicId)&&
 /^otterkill (country club|golf country club)$/i.test(x.name)&&x.city==='Campbell Hall'&&x.state==='NY'&&x.postalCode==='10916'&&
 x.address==='100 Otter Road'&&x.source==='searchCourseGroups'&&x.reviewedByOwner===true;
}
export class DeveloperAdapter{
 constructor({directory=privateDirectory,fetcher=fetch,now=Date.now,normalizeDetail=null,executionContext='agent'}={}){this.directory=directory;this.fetcher=fetcher;this.bearer=null;this.now=now;this.expiresAt=0;this.retryAt=0;this.normalizeDetail=normalizeDetail;this.executionContext=executionContext;}
 async gate(){
  const directoryStat=await lstat(this.directory);
  if(!directoryStat.isDirectory()||directoryStat.isSymbolicLink()||(directoryStat.mode&0o077))throw new Error('Developer directory must be owner-only');
  const permission=await privateJSON(join(this.directory,'permission.json'));
  const methodAllowed=this.executionContext==='owner-local'?permission.ownerOperatedLocalCallsApproved===true&&permission.noAITransfer===true:permission.developerServerCalls===true;
  if(!(permission.privateDevelopmentApproved===true||permission.companyPrivateEvaluation===true)||!methodAllowed||!(permission.tokenReissued===true||permission.currentTokenRiskAccepted===true)||typeof permission.writtenProviderPermission!=='string'||permission.writtenProviderPermission.trim().length<20)throw new Error('Provider access-method or private credential gates are not satisfied');
 }
 async request(path,options){
  if(this.now()<this.retryAt)throw new Error('Provider rate limited; wait before manual retry');
  // Only the two non-credit routes are enabled until live schema/license review.
  if(!['/auth/authenticateToken','/courses/searchCourseGroups'].includes(path))throw new Error('Endpoint not enabled');
  // No automatic retries, redirects, response logging, URLs from payloads or raw errors.
  let response;try{response=await this.fetcher(host+path,{...options,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(30000)});}catch{throw new Error('Provider transport failed; no automatic retry');}
  if(response.status===401){this.bearer=null;this.expiresAt=0;}
  if(response.status===429){const seconds=Number(response.headers?.get('retry-after'));this.retryAt=this.now()+Math.max(60000,Number.isFinite(seconds)?Math.min(seconds*1000,3600000):60000);}
  if(!response.ok)throw new Error(`Provider HTTP ${response.status}; response withheld`);
  try{return await response.json();}catch{throw new Error('Provider returned invalid JSON; response withheld');}
 }
 async authenticate(){
  await this.gate();if(this.bearer&&this.now()<this.expiresAt)return {authenticated:true};const c=await privateJSON(join(this.directory,'credentials.json'));
  if(typeof c.clientId!=='string'||!c.clientId||typeof c.activeToken!=='string'||!c.activeToken)throw new Error('Local credentials missing');
  const data=await this.request('/auth/authenticateToken',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'client_credentials',code:c.activeToken,client_id:c.clientId})});
  if(typeof data.access_token!=='string'||!data.access_token)throw new Error('Authentication response schema unrecognized; raw response withheld');
  this.bearer=data.access_token;this.expiresAt=this.now()+Math.min(300000,typeof data.expires_in==='number'&&data.expires_in>0?data.expires_in*1000:300000);return {authenticated:true}; // Bearer/refresh tokens stay in process memory only.
 }
 async search(query={}){
  await this.gate();if(!this.bearer||this.now()>=this.expiresAt)throw new Error('Authenticate first; token missing or expired');
  const body=searchBody(query);
  const raw=await this.request('/courses/searchCourseGroups',{method:'POST',headers:{Authorization:`Bearer ${this.bearer}`,'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!raw||typeof raw!=='object')throw new Error('Search schema unrecognized');
  // In-flight only. No query/result memoization, disk write, logging or server replay.
  return {saved:false,credits:0,identityVerified:false,source:'api',raw};
 }

 async recordUsage(event){
  if(!['detail-attempt','cache-hit','local-normalization'].includes(event))throw Error('Accounting event not allowlisted');
  const path=join(this.directory,'usage.ndjson');try{const s=await lstat(path);if(!s.isFile()||s.isSymbolicLink()||(s.mode&0o077))throw new Error('Usage file permissions invalid');}catch(e){if(e.code!=='ENOENT')throw e;}
  await appendFile(path,JSON.stringify({event,at:this.now()})+'\n',{mode:0o600});
 }
 async ownerRawDetail(){serverPersistenceBlocked();}
 async normalizeOwnerCache(){serverPersistenceBlocked();}
 async detail(){serverPersistenceBlocked();}

}
// The durable allowance is separate from a cache: reserve before dispatch; never auto-reset on failure.
export async function consumeSingleAllowance(directory,identity,dispatch){
 if(!verifiedIdentity(identity))throw new Error('Otterkill identity not verified');
 await mkdir(directory,{recursive:true,mode:0o700});
 const path=join(directory,'detail-attempt.json');
 const fd=await open(path,'wx',0o600); // atomic across processes; an existing attempt blocks all retries
 await fd.writeFile(JSON.stringify({publicId:identity.publicId,attempts:1,maximumCreditsAtRisk:3,state:'reserved-before-network',at:new Date().toISOString()}));await fd.sync();await fd.close();
 return dispatch();
}

export function searchContainsPublicId(value,id){if(!value||typeof value!=='object')return false;if(!Array.isArray(value)&&value.publicId===id)return true;return Object.values(value).some(v=>searchContainsPublicId(v,id));}

export function searchBody(query={}){
 const keywords=query.keywords??(query.gpsCoordinate?'':'Otterkill Country Club');if(typeof keywords!=='string'||(keywords.trim().length<2&&!(keywords.trim()===''&&query.gpsCoordinate))||keywords.length>100)throw new Error('Search keywords invalid');
 const body={keywords:keywords.trim(),rows:10,offset:0};
 for(const field of ['countryCode','regionCode'])if(query[field]!==undefined){if(typeof query[field]!=='string'||!/^[A-Za-z]{2}$/.test(query[field]))throw new Error('Search region invalid');body[field]=query[field].toUpperCase();}
 if(query.gpsCoordinate!==undefined){const g=query.gpsCoordinate;if(!g||!Number.isFinite(g.latitude)||!Number.isFinite(g.longitude)||Math.abs(g.latitude)>90||Math.abs(g.longitude)>180)throw new Error('Search GPS invalid');body.gpsCoordinate={latitude:g.latitude,longitude:g.longitude};}
 return body;
}
