// Provider clarification supplied by owner, 2026-11-13. No server course persistence.
import {realpath,lstat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,basename} from 'node:path';
export const STRACKA_CACHE_POLICY=Object.freeze({serverPayloadPersistence:false,realDeviceCacheEnabled:false,confirmedDeviceRetentionMs:null,proposedDays:30,bulkDownloads:false});
export const LICENSED_NO_STORE_HEADERS=Object.freeze({
 'Cache-Control':'private, no-store, max-age=0',
 'CDN-Cache-Control':'no-store',
 'Surrogate-Control':'no-store',
 'Pragma':'no-cache',
 'Expires':'0',
 'Vary':'Authorization, X-SoulGolf-Session',
});
export function serverPersistenceBlocked(){throw Error('Detail disabled: provider prohibits server/platform course caching; owner-local working-copy workflow retired. No request or ledger reservation made.');}
export async function assertSyntheticReviewDirectory(directory){
 const root=await realpath(directory),temp=await realpath(tmpdir()),s=await lstat(directory);
 if(dirname(root)!==temp||!basename(root).startsWith('sg-review-demo-')||s.isSymbolicLink()||!s.isDirectory()||(s.mode&0o077))serverPersistenceBlocked();
 // Offline test harness only. Production paths cannot enable this with a permission flag.
}
// Dependency-injected architectural contract, NOT a live provider route. All data must
// be explicitly synthetic; no credentials, provider SDK, filesystem or HTTP client here.
export function syntheticForwarder({authorize,reserve,upstream,account}){
 const seen=new Set();
 return async function forward(request){
  if(request?.demo!==true||![request.accountId,request.installationId,request.courseId,request.requestId].every(x=>typeof x==='string'&&/^DEMO-[A-Za-z0-9_-]+$/.test(x)))throw Error('Synthetic device-bound request required');
  if(!await authorize(request))throw Error('Device/course authorization denied');
  if(seen.has(request.requestId))throw Error('No server response replay or automatic paid retry');
  seen.add(request.requestId); // Never release after ambiguous network failure.
  await reserve(request.requestId); // Durable atomic credit guard in actual implementation.
  try{
   const bytes=await upstream(request);
   if(!(bytes instanceof Uint8Array)||bytes.byteLength>1024*1024)throw Error('Bounded synthetic response required');
   await account({requestId:request.requestId,outcome:'forwarded',billingConfirmed:false});
   return {headers:LICENSED_NO_STORE_HEADERS,bytes}; // In-flight ownership transfers to caller.
  }catch{
   await account({requestId:request.requestId,outcome:'uncertain',billingConfirmed:false});
   throw Error('Forwarding failed; no automatic retry or reservation reset');
  }
 };
}
