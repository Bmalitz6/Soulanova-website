import type {GPSHost} from '../outlinesV1/nativeClient';
import type {SourceId} from '../completeCourse/session';
import type {NativeCacheView} from './view';
import {validNinePair} from './nines';
export type PersonalNineChoice={courseId:SourceId;frontTeeId:SourceId;backTeeId:SourceId};
export type PersonalPreferenceStorage={getItem:(key:string)=>Promise<string|null>;setItem:(key:string,value:string)=>Promise<void>;removeItem:(key:string)=>Promise<void>};
// User-created selection IDs ONLY. This is never a source cache, dataset, proof or download authority.
export function createNinePreferences(storage:PersonalPreferenceStorage,host:GPSHost){
 let pending=Promise.resolve(),last='';const clock=host.now??Date.now;
 const current=(f:NativeCacheView)=>host.currentMember()===host.memberId&&f.memberScope===host.memberId&&host.ownerAllowed()&&host.foreground()&&clock()<f.cacheExpiresAt&&clock()<f.accessValidUntil;
 const verify=async(f:NativeCacheView)=>{if(!current(f))throw Error('Member preference unavailable');await host.verifyMember();if(!current(f))throw Error('Member changed');};
 const key=(f:NativeCacheView)=>'@soulanova/soulgolf/personal-nines/v1/'+[f.memberScope,f.installationScope,f.publicId].map(encodeURIComponent).join('/');
 const matches=(value:Record<string,unknown>,f:NativeCacheView)=>Object.keys(value).sort().join(',')==='backTeeId,cacheExpiresAt,courseId,frontTeeId,originalFetchedAt,schemaVersion'&&value.schemaVersion==='soulgolf.personal-nines.v1'&&value.originalFetchedAt===f.originalFetchedAt&&value.cacheExpiresAt===f.cacheExpiresAt&&(typeof value.courseId==='number'||typeof value.courseId==='string')&&validNinePair(f.normalized,value.courseId,{frontTeeId:value.frontTeeId as SourceId,backTeeId:value.backTeeId as SourceId});
 return{
  async read(f:NativeCacheView):Promise<PersonalNineChoice|null>{await pending.catch(()=>{});await verify(f);const raw=await storage.getItem(key(f));await verify(f);if(!raw)return null;try{if(raw.length>4096)throw Error();const value=JSON.parse(raw) as Record<string,unknown>;if(!matches(value,f))throw Error();return{courseId:value.courseId as SourceId,frontTeeId:value.frontTeeId as SourceId,backTeeId:value.backTeeId as SourceId};}catch{await verify(f);await storage.removeItem(key(f));return null;}},
  clear(f:NativeCacheView){const work=pending.catch(()=>{}).then(async()=>{await verify(f);await storage.removeItem(key(f));await verify(f);last='';});pending=work;return work;},
  save(f:NativeCacheView,choice:PersonalNineChoice):Promise<void>{
   if(!current(f))return Promise.reject(Error('Member preference unavailable'));
   if(!validNinePair(f.normalized,choice.courseId,choice))return Promise.resolve();
   const value=JSON.stringify({schemaVersion:'soulgolf.personal-nines.v1',originalFetchedAt:f.originalFetchedAt,cacheExpiresAt:f.cacheExpiresAt,courseId:choice.courseId,frontTeeId:choice.frontTeeId,backTeeId:choice.backTeeId}),id=key(f)+value;
   if(last===id)return Promise.resolve();
   const work=pending.catch(()=>{}).then(async()=>{await verify(f);await storage.setItem(key(f),value);await verify(f);if(await storage.getItem(key(f))!==value)throw Error('Preference save not verified');await verify(f);last=id;});pending=work;return work;
  },
 };
}
