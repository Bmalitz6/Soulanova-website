/** Additive device-cache seam. Unmounted until a reviewed native verifier/store exists.
 * Payloads never cross this coordinator: native owns encryption, validation and rendering handles.
 * A transient V3 envelope is never a cache permission.
 */
export type CacheBinding=Readonly<{member:string;device:string;publicId:string;revision:string;parserSHA256:string;nativeCommit:string}>;
export type CacheContext=Readonly<{binding:CacheBinding;proofUntil:number;subscriptionUntil:number}>;
export type VerifiedCacheEntry=Readonly<{binding:CacheBinding;handle:string;originalFetchedAt:number;cacheValidUntil:number;subscriptionUntil:number}>;
export type CacheResult=Readonly<{status:'hit';entry:VerifiedCacheEntry}|{status:'miss'|'blocked'|'cancelled'}>;
export interface SecureCourseCachePort {
 /** Both methods must verify the new signed permission and current binding natively.
  * Native MUST NOT accept the legacy devicePersistence:false V3 envelope here. */
 restore(context:CacheContext):Promise<VerifiedCacheEntry|null>;
 /** Accepts only an opaque native receipt from a newly verified cache-authorized delivery. */
 commit(context:CacheContext,receipt:string):Promise<VerifiedCacheEntry>;
 invalidate(binding:CacheBinding):Promise<void>;
 purgeMember(member:string):Promise<void>;
}
const finite=(n:number)=>Number.isFinite(n)&&n>0;
export function calendarYearDeadline(fetched:number){
 const d=new Date(fetched);if(!Number.isFinite(d.getTime()))return NaN;
 const month=d.getUTCMonth();d.setUTCFullYear(d.getUTCFullYear()+1);
 // Clamp leap day to February's last day, never silently grant March retention.
 if(d.getUTCMonth()!==month)d.setUTCDate(0);
 return d.getTime();
}
const key=(b:CacheBinding)=>JSON.stringify([b.member,b.device,b.publicId,b.revision,b.parserSHA256,b.nativeCommit]);
const bindingValid=(b:CacheBinding)=>Object.values(b).every(v=>typeof v==='string'&&v.length>0&&v.length<=256);
function contextValid(c:CacheContext,now:number){return bindingValid(c.binding)&&finite(c.proofUntil)&&finite(c.subscriptionUntil)&&c.proofUntil>now&&c.subscriptionUntil>now;}
function entryValid(e:VerifiedCacheEntry,c:CacheContext,now:number){return key(e.binding)===key(c.binding)&&typeof e.handle==='string'&&!!e.handle&&finite(e.originalFetchedAt)&&e.originalFetchedAt<=now&&finite(e.cacheValidUntil)&&finite(e.subscriptionUntil)&&e.cacheValidUntil>now&&e.cacheValidUntil<=calendarYearDeadline(e.originalFetchedAt)&&e.cacheValidUntil<=e.subscriptionUntil&&e.cacheValidUntil<=c.subscriptionUntil;}
export function createCourseCacheCoordinator(port:SecureCourseCachePort,current:()=>Promise<CacheContext|null>,now=Date.now){
 let generation=0;const pending=new Map<string,Promise<CacheResult>>();
 async function active(expected:CacheContext,g:number){const c=await current();return g===generation&&!!c&&contextValid(c,now())&&key(c.binding)===key(expected.binding)?c:null;}
 async function lookup(c:CacheContext,g:number):Promise<CacheResult>{
  if(!contextValid(c,now()))return{status:'blocked'};
  const entry=await port.restore(c),latest=await active(c,g);
  if(!latest)return{status:'cancelled'};
  if(!entry)return{status:'miss'};
  if(!entryValid(entry,latest,now())){await port.invalidate(c.binding);return{status:'miss'};}
  return{status:'hit',entry};
 }
 return{
  /** Cache first; never acquires data, renews grants, or calls a provider on a miss. */
  async open():Promise<CacheResult>{
   const g=generation,c=await current();if(g!==generation)return{status:'cancelled'};
   if(!c||!contextValid(c,now()))return{status:'blocked'};
   const k=key(c.binding),existing=pending.get(k);if(existing)return existing;
   const request=lookup(c,g);pending.set(k,request);
   try{return await request;}finally{if(pending.get(k)===request)pending.delete(k);}
  },
  /** Explicit new-delivery path only; opaque receipt is not a token or raw course. */
  async accept(receipt:string):Promise<CacheResult>{
   const g=generation,c=await current();if(!c||g!==generation||!contextValid(c,now())||typeof receipt!=='string'||!receipt||receipt.length>512)return{status:'blocked'};
   const entry=await port.commit(c,receipt),latest=await active(c,g);
   if(!latest){await port.invalidate(c.binding);return{status:'cancelled'};}
   if(!entryValid(entry,latest,now())){await port.invalidate(c.binding);return{status:'blocked'};}
   return{status:'hit',entry};
  },
  /** Account/security changes invalidate in-flight restores; no background paid retry. */
  reset(){generation++;pending.clear();},
  async logout(member:string){generation++;pending.clear();await port.purgeMember(member);},
  async invalidate(){generation++;pending.clear();const c=await current();if(c)await port.invalidate(c.binding);},
 };
}
