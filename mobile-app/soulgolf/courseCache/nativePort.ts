import type {NativeCacheView} from './view';
import type {SourceId} from '../completeCourse/session';
import type {GPSHost} from '../outlinesV1/nativeClient';
export interface NativeDeviceCourseCacheBridge {
 deviceCourseCacheVersion?:'soulgolf.device-course-cache.v1';
 deviceCacheOpen(config:{developmentProjectRef:string;memberId:string;accessToken:string;publicId:string;publishableKey?:string}):Promise<{status:'miss'}|({status:'hit'}&NativeCacheView)>;
 deviceCacheCommit(config:{memberId:string;signedAcquisition:unknown;normalizedJSON:string}):Promise<{status:'hit'}&NativeCacheView>;
 deviceCacheSelect(config:{memberId:string;publicId:string;selection:{courseId?:SourceId;teeId?:SourceId;holeNumber:number}}):Promise<unknown>;
 deviceCacheClear():Promise<unknown>;
}
export function nativeCacheClient(bridge:NativeDeviceCourseCacheBridge,host:GPSHost){
 let generation=0,disposed=false;const pending=new Map<string,Promise<NativeCacheView|null>>();
 const current=()=>!disposed&&host.ownerAllowed()&&host.foreground()&&host.currentMember()===host.memberId;
 const verify=async()=>{if(!current())throw Error('Saved course access unavailable.');await host.verifyMember();if(!current())throw Error('Member changed.');const token=await host.accessToken();if(!token)throw Error('Sign in to view saved courses.');return token;};
 return{
  async open(publicId:string){
   if(bridge.deviceCourseCacheVersion!=='soulgolf.device-course-cache.v1')return null;
   const existing=pending.get(publicId);if(existing)return existing;
   if(!/^[-A-Za-z0-9_:]{1,150}$/.test(publicId))throw Error('Course provider identity is invalid.');
   const start=generation,work=(async()=>{const token=await verify(),publishableKey=process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;const result=await bridge.deviceCacheOpen({developmentProjectRef:'rhkaerduobytsmezllpe',memberId:host.memberId,accessToken:token,publicId,...(publishableKey?{publishableKey}:{})});await verify();if(start!==generation||!current())throw Error('Member changed.');if(result.status==='miss')return null;if(result.schemaVersion!=='soulgolf.device-course-cache-view.v1'||result.memberScope!==host.memberId||result.publicId!==publicId||result.accessValidUntil<=(host.now??Date.now)())throw Error('Saved course access could not be verified.');return result;})();pending.set(publicId,work);try{return await work;}finally{if(pending.get(publicId)===work)pending.delete(publicId);}
  },
  async commit(signedAcquisition:unknown,normalizedJSON:string){const start=generation;await verify();const value=await bridge.deviceCacheCommit({memberId:host.memberId,signedAcquisition,normalizedJSON});await verify();if(start!==generation||!current())throw Error('Member changed.');return value;},
  async select(publicId:string,selection:{courseId?:SourceId;teeId?:SourceId;holeNumber:number}){await verify();await bridge.deviceCacheSelect({memberId:host.memberId,publicId,selection});},
  clear(){generation++;pending.clear();void bridge.deviceCacheClear().catch(()=>{});},
  dispose(){disposed=true;generation++;pending.clear();void bridge.deviceCacheClear().catch(()=>{});},
 };
}
