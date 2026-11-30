import {fullTee} from './nines';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {createNinePreferences} from './ninePreferences';
import {decodeGPSBytes} from '../outlinesV1/decode';
import {utf8Bytes} from '../outlinesV1/nativeClient';
import {normalizeCompleteCourse} from '../completeCourse/associationV2/complete-course-normalize.mjs';
import reviewedCourses from '../completeCourse/contracts/reviewed-course-identities.json';
import type {CompleteNativeBridge} from '../completeCourse/nativeGateway';
import type {GPSHost} from '../outlinesV1/nativeClient';
import {createCourseOutlineSession} from '../outlinesV1/courseSession';
import {createCourseBrowser} from '../completeCourse/browser';
import {reviewedDirectoryBinding} from '../completeCourse/reviewedDirectory';
import type {CourseGeometryGateway,CourseMapSession} from '../memberCourses/flow';
import {nativeCacheClient,type NativeDeviceCourseCacheBridge} from './nativePort';
import {createCacheViewSession} from './session';
import type {NativeCacheView} from './view';
/** Cache misses alone never authorize an acquisition: the unchanged base gateway owns that gate. */
export function withDeviceCourseCache(bridge:CompleteNativeBridge&Partial<NativeDeviceCourseCacheBridge>,host:GPSHost,base:CourseGeometryGateway,readFix?:CourseMapSession['readFix'],options:{beforeOpen?:()=>Promise<unknown>}={}):CourseGeometryGateway{
 if(bridge.deviceCourseCacheVersion!=='soulgolf.device-course-cache.v1'||!bridge.deviceCacheOpen||!bridge.deviceCacheCommit||!bridge.deviceCacheClear||!bridge.deviceCacheSelect)return base;
 const preferences=createNinePreferences(AsyncStorage,host),client=nativeCacheClient(bridge as NativeDeviceCourseCacheBridge,host),tickets=new Map<string,NativeCacheView>();
 let source:ReturnType<typeof createCacheViewSession>|null=null,map:CourseMapSession|null=null,selected:NativeCacheView|null=null,hidden=false,generation=0;
 const current=()=>host.currentMember()===host.memberId&&host.ownerAllowed();
 const restoreChoices=async(f:NativeCacheView)=>{if(f.normalized.teeCards.some(t=>t.courseId===f.selection?.courseId&&t.teeId===f.selection?.teeId&&fullTee(t)))return f;try{const roundSelection=await preferences.read(f);return roundSelection?{...f,roundSelection}:f;}catch{return f;}};
 const bind=(f:NativeCacheView)=>{
  const raw=createCacheViewSession(f,()=>current()?{member:host.memberId,installation:f.installationScope}:null,host.now??Date.now,selection=>{void client.select(f.publicId,selection).catch(()=>{});if(selection.fullTeeSelected)void preferences.clear(f).catch(()=>{});else if(selection.courseId!==undefined&&selection.frontTeeId!==undefined&&selection.backTeeId!==undefined)void preferences.save(f,{courseId:selection.courseId,frontTeeId:selection.frontTeeId,backTeeId:selection.backTeeId}).catch(()=>{});});
  source=raw;const complete=createCourseBrowser(raw,()=>!hidden),outline=createCourseOutlineSession(()=>null,host.now??Date.now);
  map={complete,session:outline,classification:'STRACKA_INTERNAL',courseName:f.normalized.name??'Course',readFix,fieldRoundOptions:()=>{
   const now=(host.now??Date.now)();
   if(hidden||!current()||!host.foreground()||!['2XS4FGGP','2FYFPX7Z'].includes(f.publicId)||f.memberScope!==host.memberId||f.normalized.publicId!==f.publicId||now>=Math.min(f.cacheExpiresAt,f.accessValidUntil)||!source?.read())return[];
   return f.normalized.teeCards.flatMap(card=>{
    const rows=card.holes.filter(row=>row.canonicalHoleNumber!==null).sort((a,b)=>(a.canonicalHoleNumber??0)-(b.canonicalHoleNumber??0));
    if(rows.length!==18||rows.some((row,index)=>row.canonicalHoleNumber!==index+1))return[];
    const courseName=card.courseName??f.normalized.name??'Stony Ford Golf Course';
    const correctCourse=f.publicId==='2XS4FGGP'?/stony\s+ford/i.test(courseName):/otterkill|country\s+club\s+at\s+otterkill/i.test(courseName);
    if(!correctCourse)return[];
    return[{publicId:f.publicId as '2XS4FGGP'|'2FYFPX7Z',courseId:card.courseId,courseName,teeId:card.teeId,teeName:card.teeName??'Unnamed tee',pars:rows.map(row=>row.facts.par?.value??null)}];
   });
  },holes:()=>[...(complete.read()?.holeNumbers??[])],selectHole:n=>!hidden&&complete.selectHole(n),clear(){complete.clear('END_ROUND');outline.clear('end-round');},dispose(){complete.dispose();outline.dispose();}};return map;
 };
 return{...base,customerReceive:true,
  async readiness(course){const id=reviewedDirectoryBinding(course)?.publicId;if(!id)return base.readiness(course);const revision=generation;
   try{await options.beforeOpen?.();const frame=await client.open(id);if(revision!==generation||!current())return{ready:false,reason:'Your member session changed.'};if(!frame)return base.readiness(course);const ticket='cache:'+frame.handle;tickets.set(ticket,frame);return{ready:true,ticket,reason:''};}
   catch{return{ready:false,reason:'Saved course access could not be verified. No new download was made.'};}
  },
  async receive(course,ticket){const frame=tickets.get(ticket);if(!frame){const transient=await base.receive(course,ticket),id=reviewedDirectoryBinding(course)?.publicId;if(id)try{const saved=await client.open(id);if(saved&&current()&&host.foreground()){transient.dispose();selected=await restoreChoices(saved);hidden=false;return bind(selected);}}catch{/* Keep only the original independently valid RAM view, never retry acquisition. */}return transient;}tickets.delete(ticket);if(reviewedDirectoryBinding(course)?.publicId!==frame.publicId||!current()||!host.foreground())throw Error('Saved course binding changed.');selected=await restoreChoices(frame);hidden=false;map?.dispose();return bind(selected);},
  async visibility(state){if(!selected)return base.visibility?.(state)??true;if(state==='inactive'){hidden=true;return true;}const revision=generation;
   try{const frame=await client.open(selected.publicId);if(!frame||revision!==generation||!current())throw Error('Saved course authorization is unavailable.');
    const ok=source?.renew(frame)===true;if(!ok)throw Error('Saved course identity or original expiry changed.');hidden=false;return true;
   }catch{if(revision===generation&&current()){hidden=true;map?.complete?.clear('CACHE_READ_SUSPENDED');}return false;}
  },
  clear(){generation++;tickets.clear();map?.dispose();map=null;selected=null;hidden=false;client.clear();base.clear();},
  dispose(){generation++;tickets.clear();map?.dispose();map=null;selected=null;client.dispose();base.dispose();},
 };
}

/** Optional persistence failure never discards the successful transient delivery or retries it. */
export function withDeviceCacheReceive(bridge:CompleteNativeBridge,host:GPSHost,options:{replacement?:(input:{signedPermission:unknown;signedAcquisition:unknown;signedAccess:unknown;normalizedJSON:string})=>Promise<unknown>;requirePersistence?:boolean}={}):CompleteNativeBridge{
 if(bridge.deviceCourseCacheVersion!=='soulgolf.device-course-cache.v1'||!bridge.deviceCacheCommit||!bridge.deviceCacheOpen||!bridge.deviceCacheClear||!bridge.deviceCacheSelect)return bridge;
 const client=nativeCacheClient(bridge as CompleteNativeBridge&NativeDeviceCourseCacheBridge,host);
 return{...bridge,supportedCompleteCourseDiscoveryProviders:bridge.supportedCompleteCourseDiscoveryProviders,async completeCourseReceive(config){const value=await bridge.completeCourseReceive(config);
  if(value.deviceCacheAcquisition&&Object.hasOwn(reviewedCourses,value.policy.publicId)){
   const bytes=utf8Bytes(value.body);try{const decoded=decodeGPSBytes(bytes),review=reviewedCourses[value.policy.publicId as keyof typeof reviewedCourses],sourceGPS=decoded.representation==='compressed-data'?decoded.items:decoded.root.gpsItems;
    const normalized=normalizeCompleteCourse(decoded.root,Array.isArray(sourceGPS)?sourceGPS:null,{expectedPublicId:value.policy.publicId,bounds:review.bounds});
    const normalizedJSON=JSON.stringify(normalized);
    if(options.replacement){
     const token=await host.accessToken();if(!token||host.currentMember()!==host.memberId||!host.ownerAllowed()||!host.foreground())throw Error('Member context changed before cache replacement.');
     const authority=(bridge as CompleteNativeBridge&{deviceCacheReplacementAuthority?:(config:unknown)=>Promise<{signedPermission:unknown;signedAccess:unknown}>}).deviceCacheReplacementAuthority;
     if(!authority)throw Error('Signed cache replacement permission is unavailable.');
     const issued=await authority({memberId:host.memberId,developmentProjectRef:'rhkaerduobytsmezllpe',accessToken:token,publicId:value.policy.publicId,signedAcquisition:value.deviceCacheAcquisition});
     await options.replacement({signedPermission:issued.signedPermission,signedAccess:issued.signedAccess,signedAcquisition:value.deviceCacheAcquisition,normalizedJSON});
    }else await client.commit(value.deviceCacheAcquisition,normalizedJSON);
   }catch{
    // Production's legacy RAM view remains optional, but owner-field Release must
    // never report acquisition as durable when signed replacement did not complete.
    if(options.requirePersistence||options.replacement)throw Error('Course was received, but encrypted cache replacement could not be verified. The previous saved course remains active.');
   }finally{bytes.fill(0);}
  }return value;
 }};
}
