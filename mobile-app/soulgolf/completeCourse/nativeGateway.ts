import {withDeviceCourseCache,withDeviceCacheReceive} from '../courseCache/gateway';
import type {NativeDeviceCourseCacheBridge} from '../courseCache/nativePort';
import {reviewedDirectoryBinding} from './reviewedDirectory';
import reviewedCourses from './contracts/reviewed-course-identities.json';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import type {GPSHost} from '../outlinesV1/nativeClient';
import {utf8Bytes} from '../outlinesV1/nativeClient';
import {createCourseOutlineSession} from '../outlinesV1/courseSession';
import type {CourseGeometryGateway,CourseMapSession,CourseEvent} from '../memberCourses/flow';
import {createCompleteCourseSession,type CompleteAuthority} from './session';
import {createCourseBrowser} from './browser';
import {createMemberCourseV2Gateway,type MemberCourseV2Bridge} from './memberV2Gateway';
import {profileRenewalFailureDetails} from '../profileRenewalFailure';
import type {WatchV3DiagnosticFailure,WatchV3DiagnosticStage,WatchV3DiagnosticRoute} from '../watchV3RequestDiagnostics';
type NativeGatewayDiagnostic=(memberId:string,stage:WatchV3DiagnosticStage,code:string,route?:WatchV3DiagnosticRoute,httpStatus?:number,failure?:WatchV3DiagnosticFailure)=>void;
export interface CompleteNativeBridge extends Partial<NativeDeviceCourseCacheBridge> {
 deviceCacheMigrateEnrollmentProfile?(config:unknown):Promise<{status:string;providerRequests:0;courseDataRead:false}>;
 /** Verifies an existing profile or creates first-time enrollment without reading course cache. */
 deviceCacheEnsureEnrollmentProfile?(config:unknown):Promise<{status:string;mode?:string;providerRequests:0;courseDataRead:false}>;
 supportedCompleteCourseDiscoveryProviders?:readonly string[];
 completeCoursePrepare(config:unknown):Promise<{ready:boolean;reason?:string;ticket?:string;publicId?:string;courseName?:string;policySHA256?:string;requestUsed?:boolean}>;
 completeCourseReceive(config:unknown):Promise<{schemaVersion:string;deviceCacheAcquisition?:unknown;body:string;policy:CompleteAuthority['policy'];policySHA256:string;envelope:CompleteAuthority['envelope'];peerVerified:boolean;identityVerified:boolean;statusUntil:number;temporaryInactiveAllowed:boolean}>;
 completeCourseStatus(config:unknown):Promise<{active:boolean;publicId:string;policySHA256:string;validUntil:number}>;
 completeCourseRecordEvent?(config:unknown):Promise<unknown>;
 completeCourseRecordDiagnostic?(config:unknown):Promise<unknown>;
 completeCourseClear():Promise<unknown>;
 deviceCacheReplacementAuthority?(config:unknown):Promise<{signedPermission:unknown;signedAccess:unknown}>;
 deviceCacheReplacementPreflight?(config:unknown):Promise<{ready:boolean;providerRequests:0}>;
 deviceCacheReplacementStage?(config:unknown):Promise<unknown>;
 deviceCacheReplacementSignProof?(config:unknown):Promise<unknown>;
 deviceCacheReplacementRecordProof?(config:unknown):Promise<unknown>;
 deviceCacheReplacementMarkCommitAttempted?(config:unknown):Promise<unknown>;
 deviceCacheReplacementPending?(config:unknown):Promise<unknown>;
 deviceCacheReplacementV2Readback?(config:unknown):Promise<unknown>;
 deviceCacheReplacementActivate?(config:unknown):Promise<unknown>;
 deviceCacheReplacementDiscard?(config:unknown):Promise<unknown>;
}
// Additive native contract only. No URL, credentials, policy or acquisition allowance is minted in JS.
function createTransientCompleteGateway(bridge:CompleteNativeBridge,host:GPSHost,readFix?:(signal?:AbortSignal)=>Promise<import('../canonical/src/domain/types').Fix>,cachePermissionPreflight=false,diagnostic?:NativeGatewayDiagnostic):CourseGeometryGateway {
 const now=host.now??Date.now;let revision=0,disposed=false,map:CourseMapSession|null=null,visibility:((s:'active'|'inactive')=>Promise<boolean>)|null=null,pending=Promise.resolve();
 let enrollmentValidUntil=0,enrollmentFlight:Promise<boolean>|null=null;
 let eventPending=Promise.resolve();
 const emit=(ticket:string,event:CourseEvent)=>{eventPending=eventPending.then(()=>bridge.completeCourseRecordEvent?.({memberId:host.memberId,ticket,event})).then(()=>{},()=>{});};
 const directory=(course:DiscoveryCourse)=>bridge.supportedCompleteCourseDiscoveryProviders?.includes('SoulanovaVerifiedDirectory')?reviewedDirectoryBinding(course):null;
 const selectionIdentity=(course:DiscoveryCourse)=>{const b=directory(course);return b?'reviewed-directory:'+b.publicId:null;};
 const courseIdentity=(c:DiscoveryCourse)=>selectionIdentity(c)??JSON.stringify([c.source,c.key,typeof c.course?.id,c.course?.id??null]);
 const tickets=new Map<string,{courseKey:string;publicId:string;hash:string;name:string}>();
 const identity=()=>!disposed&&host.ownerAllowed()&&host.currentMember()===host.memberId;
 const allowed=()=>identity()&&host.foreground();
 const verify=async()=>{if(!allowed())throw Error('Member or foreground changed.');await host.verifyMember();if(!allowed())throw Error('Member changed.');const accessToken=await host.accessToken();if(!accessToken)throw Error('Sign in to continue.');return accessToken;};
 const ensureEnrollmentProfile=async(accessToken:string):Promise<boolean>=>{
  if(enrollmentValidUntil>now())return true;
  if(enrollmentFlight)return enrollmentFlight;
  const operation=(async()=>{
  // The native ensure operation chooses the correct secure path: reuse/renew
  // an enrolled identity, recover a revoked identity, or create first-time
  // enrollment. The old migration-only bridge cannot enroll a new customer.
  // Course selection must use the unified native operation. It renews an
  // existing profile or performs first-time enrollment; the migration-only
  // method cannot create an identity for a new member.
  const ensure=bridge.deviceCacheEnsureEnrollmentProfile;
  if(!ensure){
   diagnostic?.(host.memberId,'native_bridge_availability_checked','enrollment_method_missing','course_acquisition');
   throw Error('Secure device setup is unavailable. Your saved course and scores are unchanged.');
  }
  diagnostic?.(host.memberId,'profile_state_check_started','native_profile_state_check_started','course_acquisition');
  try{
   await host.verifyMember();
   if(host.currentMember()!==host.memberId)throw Error('Signed-in account changed.');
   diagnostic?.(host.memberId,'enrollment_initiation_started','native_enrollment_method_invoked','course_acquisition');
   const result=await ensure({memberId:host.memberId,developmentProjectRef:'rhkaerduobytsmezllpe',accessToken});
   const accepted=['verified','enrolled'].includes(result?.status)&&result.providerRequests===0&&result.courseDataRead===false&&host.currentMember()===host.memberId;
   diagnostic?.(host.memberId,'profile_state_check_completed',accepted?(result.status==='enrolled'?'device_enrollment_completed':'device_profile_verified'):'native_enrollment_result_rejected','course_acquisition');
   if(!accepted)throw Error('Secure device setup did not complete. Your saved course and scores are unchanged.');
   enrollmentValidUntil=now()+60_000;
   return true;
  }catch(error){
   const failure=profileRenewalFailureDetails(error);
   diagnostic?.(host.memberId,'native_transport_failed','device_enrollment_or_renewal_failed','course_acquisition',failure.httpStatus,failure);
   throw error;
  }
  })();
  enrollmentFlight=operation;
  try{return await operation;}finally{if(enrollmentFlight===operation)enrollmentFlight=null;}
 };
 const clear=()=>{revision++;map?.dispose();map=null;visibility=null;tickets.clear();pending=eventPending.then(()=>bridge.completeCourseClear()).then(()=>{},()=>{});};
 return {customerReceive:true,selectionIdentity,
  async prepareForCourseSelection(){return ensureEnrollmentProfile(await verify());},
  async readiness(course:DiscoveryCourse){await pending;const start=revision,accessToken=await verify(),binding=directory(course);
   // Profile migration precedes the first course authorization. It uses only
   // the enrolled device profile and does not require a previous course cache
   // or acquisition envelope. Native code is responsible for verifying the
   // CA signature, mTLS identity, Secure Enclave proof, expiry and exact delta.
   if(!await ensureEnrollmentProfile(accessToken)||!identity()||start!==revision)return{ready:false,reason:'Secure device setup could not be completed. Your account and saved rounds are unchanged.'};
   const result=await bridge.completeCoursePrepare({memberId:host.memberId,developmentProjectRef:'rhkaerduobytsmezllpe',accessToken,course:{sourceProvider:binding?.sourceProvider??'OpenGolf',providerId:binding?.sourceCourseId??course.course?.id,name:course.name,city:course.city,state:binding?(reviewedCourses as Record<string,typeof reviewedCourses['2FYFPX7Z']>)[binding.publicId].identityReview.regionCode:course.state,zip:course.zip,address:course.course?.address,location:course.course?.location}});
   if(!allowed()||start!==revision)return{ready:false,reason:'Member changed.'};
   if(!result.ready||!result.ticket||!result.publicId||(binding&&binding.publicId!==result.publicId)||!Object.hasOwn(reviewedCourses,result.publicId)||!result.policySHA256||!/^[a-f0-9]{64}$/.test(result.policySHA256))return{ready:false,requestUsed:result.requestUsed===true,reason:result.reason??'Course references are not available for this session.'};
   if(cachePermissionPreflight&&result.publicId==='2XS4FGGP'){
    try{
     const preflight=bridge.deviceCacheReplacementPreflight;
     if(!preflight)throw Error('Signed cache permission preflight is unavailable.');
     const preflightResult=await preflight({memberId:host.memberId,developmentProjectRef:'rhkaerduobytsmezllpe',accessToken,publicId:result.publicId,acquisitionPolicySHA256:result.policySHA256});
     await verify();
     if(!allowed()||start!==revision||preflightResult?.ready!==true||preflightResult.providerRequests!==0)throw Error('Signed cache permission is not ready.');
    }catch{return{ready:false,reason:'Course access could not be confirmed. Your saved course and round are unchanged.'};}
   }
   tickets.set(result.ticket,{courseKey:courseIdentity(course),publicId:result.publicId,hash:result.policySHA256,name:result.courseName??course.name});return{ready:true,ticket:result.ticket,reason:''};
  },
  async receive(course,ticket){const expected=tickets.get(ticket),start=revision;if(!expected||expected.courseKey!==courseIdentity(course))throw Error('Course authorization unavailable.');tickets.delete(ticket);
   const accessToken=await verify();emit(ticket,{stage:'receive-start',reason:'none'});const value=await bridge.completeCourseReceive({memberId:host.memberId,developmentProjectRef:'rhkaerduobytsmezllpe',accessToken,ticket});await verify();
   emit(ticket,{stage:'received',reason:'none'});const p=value.policy,e=value.envelope;
   if(!allowed()||start!==revision||value.schemaVersion!=='soulgolf.complete-course-native-frame.v1'||!value.peerVerified||!value.identityVerified||value.policySHA256!==expected.hash||p?.publicId!==expected.publicId||p.binding?.memberScope!==host.memberId||e?.coursePolicySHA256!==expected.hash||!Number.isSafeInteger(value.statusUntil)||value.statusUntil<=now()||value.statusUntil>now()+30000||typeof value.body!=='string'||value.body.length>8388608)throw Error('Course delivery could not be verified. No automatic retry.');
   const temporaryInactiveAllowed=value.temporaryInactiveAllowed;
   let active=true,hidden=false,resuming=false,statusUntil=value.statusUntil,lifecycle=0,flight:Promise<boolean>|null=null;
   const authority:CompleteAuthority={policy:p,policySHA256:value.policySHA256,envelope:e};
   const source=createCompleteCourseSession(()=>active&&identity()&&(host.foreground()||hidden&&temporaryInactiveAllowed)&&now()<statusUntil?authority:null,now);
   const complete=createCourseBrowser(source,()=>!hidden&&!resuming);
   const recordEvent=(event:CourseEvent)=>emit(ticket,event);
   const bytes=utf8Bytes(value.body);try{if(!complete.accept(bytes))throw Error('Course identity or source authority was rejected. No automatic retry.');}catch(error){complete.dispose();throw error;}finally{bytes.fill(0);value.body='';}
   recordEvent({stage:'accepted',reason:'none'});
   const clearReasons:Record<string,CourseEvent['reason']>={EXPIRED:'expiry',STATUS_EXPIRED:'status-expired',STATUS_UNAVAILABLE:'status-unavailable',EXPIRED_OR_HOST_CHANGED:'host-changed',CLOCK:'clock',END_ROUND:'end-round',DISPOSED:'disposed'};
   source.subscribe(()=>{if(!source.read())recordEvent({stage:'clear',reason:clearReasons[source.diagnostic().issue??'']??'source-rejected'});});
   // Capture allowlisted counts immediately, without delaying display or retaining source in a log.
   const snapshot=complete.diagnostic().parseSnapshot;if(snapshot&&bridge.completeCourseRecordDiagnostic)void bridge.completeCourseRecordDiagnostic({memberId:host.memberId,ticket,summary:snapshot}).catch(()=>{});
   let timer:ReturnType<typeof setTimeout>|undefined,poll:ReturnType<typeof setInterval>|undefined;const expire=()=>{clearTimeout(timer);timer=setTimeout(()=>{active=false;clearInterval(poll);complete.clear('STATUS_EXPIRED');},Math.max(0,Math.min(statusUntil,e.displayUntil)-now()));};expire();
   const renew=():Promise<boolean>=>{if(flight)return flight;const change=lifecycle;flight=(async()=>{try{const accessToken=await verify();const s=await bridge.completeCourseStatus({memberId:host.memberId,developmentProjectRef:'rhkaerduobytsmezllpe',accessToken,ticket});if(!active||change!==lifecycle)return false;if(!allowed()||!s.active||s.publicId!==expected.publicId||s.policySHA256!==expected.hash||!Number.isSafeInteger(s.validUntil)||s.validUntil<=now()||s.validUntil>now()+30000)throw Error('Status unavailable');statusUntil=s.validUntil;expire();return true;}catch{if((change!==lifecycle||hidden)&&identity()&&now()<statusUntil)return false;active=false;clearInterval(poll);complete.clear('STATUS_UNAVAILABLE');return false;}finally{flight=null;}})();return flight;};
   poll=setInterval(()=>{if(active&&!hidden&&!resuming&&allowed())void renew();},15000);
   visibility=async state=>{recordEvent({stage:state==='inactive'?'inactive':'resumed',reason:'none'});lifecycle++;if(state==='inactive'){hidden=true;if(!temporaryInactiveAllowed||now()>=statusUntil){active=false;clearInterval(poll);complete.clear('STATUS_EXPIRED');return false;}return true;}hidden=false;resuming=true;if(!active||now()>=statusUntil||now()>=e.displayUntil){active=false;clearInterval(poll);complete.clear('EXPIRED');resuming=false;return false;}if(flight)await flight;const ok=await renew();resuming=false;return ok&&active;};
   const outline=createCourseOutlineSession(()=>null,now);
   map={recordEvent,session:outline,complete,readFix,classification:'STRACKA_INTERNAL',courseName:expected.name,holes:()=>[...(complete.read()?.holeNumbers??[])],selectHole:n=>{const ok=!hidden&&!resuming&&complete.selectHole(n);if(ok)recordEvent({stage:'hole-selected',reason:'none'});return ok;},clear:()=>{active=false;clearTimeout(timer);clearInterval(poll);complete.clear('END_ROUND');outline.clear('end-round');},dispose:()=>{active=false;clearTimeout(timer);clearInterval(poll);complete.dispose();outline.dispose();}};return map;
  },visibility:state=>visibility?.(state)??Promise.resolve(true),clear,dispose(){clear();disposed=true;},
 };
}

export function createCompleteGateway(bridge:CompleteNativeBridge,host:GPSHost,readFix?:CourseMapSession['readFix'],receiveOptions:Parameters<typeof withDeviceCacheReceive>[2]&{preflightPermission?:boolean;recoverReplacement?:()=>Promise<unknown>;diagnostic?:(code:string)=>void;nativeDiagnostic?:NativeGatewayDiagnostic;memberDiscovery?:Parameters<typeof createMemberCourseV2Gateway>[3]}={}):CourseGeometryGateway{
 // Prefer the current bearer-authenticated member route whenever it is compiled
 // into the signed app. This path has no enrollment-profile, client-certificate
 // or manually provisioned course-policy prerequisite. Older bridges remain
 // readable during rollout, but a V2-capable build never falls back to them.
 if(typeof (bridge as unknown as Partial<MemberCourseV2Bridge>).memberCourseV2Acquire==='function'&&
    typeof (bridge as unknown as Partial<MemberCourseV2Bridge>).memberCourseV2Open==='function'&&
    typeof (bridge as unknown as Partial<MemberCourseV2Bridge>).memberCourseV2Store==='function')
  return createMemberCourseV2Gateway(bridge as unknown as MemberCourseV2Bridge,host,readFix,receiveOptions.memberDiscovery);
 return withDeviceCourseCache(bridge,host,createTransientCompleteGateway(withDeviceCacheReceive(bridge,host,receiveOptions),host,readFix,receiveOptions.preflightPermission===true,receiveOptions.nativeDiagnostic),readFix,{...(receiveOptions.recoverReplacement?{beforeOpen:receiveOptions.recoverReplacement}:{}),...(receiveOptions.diagnostic?{diagnostic:receiveOptions.diagnostic}:{})});
}
