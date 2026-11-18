import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import type {CourseGeometryGateway,CourseMapSession} from './flow';
import {utf8Bytes,type GPSHost} from '../outlinesV1/nativeClient';
import {createCourseOutlineSession,type CourseOutlineAuthorization} from '../outlinesV1/courseSession';
import {reviewValid} from '../outlinesV1/adapter';
export interface MemberCourseNativeBridge {
 gpsCoursePrepare(config:{memberId:string;developmentProjectRef:string;accessToken:string;course:unknown}):Promise<{ready:boolean;reason?:string;ticket?:string;publicId?:string;courseName?:string;policySHA256?:string;requestUsed?:boolean}>;
 gpsCourseReceive(config:{memberId:string;accessToken:string;ticket:string}):Promise<{body:string;envelope:unknown;authority:CourseOutlineAuthorization;peerVerified:boolean;identityVerified:boolean;statusUntil:number;temporaryInactiveAllowed?:boolean;coverage?:readonly {holeNumber:number;sourceChainCount:number}[]}>;
 gpsCourseStatus(config:{memberId:string;accessToken:string;ticket:string}):Promise<{active:boolean;publicId:string;policySHA256:string;validUntil:number}>;
 gpsCourseClear():Promise<unknown>;
}
// Only independently verified native policy can mint tickets/authority. No fixtures or grants here.
export function createMemberCourseGateway(bridge:MemberCourseNativeBridge|null,host:GPSHost):CourseGeometryGateway{
 const now=host.now??Date.now;let generation=0,disposed=false,current:CourseMapSession|null=null,pendingClear=Promise.resolve(),onVisibility:((state:'active'|'inactive')=>Promise<boolean>)|null=null;
 const tickets=new Map<string,{publicId:string;policySHA256:string;courseName:string;discoveryKey:string}>();
 const identity=()=>!disposed&&host.currentMember()===host.memberId&&host.ownerAllowed();
 const allowed=()=>identity()&&host.foreground();
 const verify=async()=>{if(!allowed())throw Error('Your member session is unavailable.');await host.verifyMember();if(!allowed())throw Error('Your member session changed.');const token=await host.accessToken();if(!token)throw Error('Sign in to view course maps.');return token;};
 const clear=()=>{generation++;current?.dispose();current=null;onVisibility=null;tickets.clear();pendingClear=(bridge?.gpsCourseClear()??Promise.resolve()).then(()=>{},()=>{});};
 return {async readiness(course:DiscoveryCourse){
   if(!bridge)return{ready:false,reason:'Secure course maps are not yet available in this installed build.'};await pendingClear;
   const revision=generation,token=await verify();const result=await bridge.gpsCoursePrepare({memberId:host.memberId,developmentProjectRef:'rhkaerduobytsmezllpe',accessToken:token,course:{name:course.name,city:course.city,state:course.state,zip:course.zip,providerId:course.course?.id,address:course.course?.address,location:course.course?.location}});
   if(!allowed()||revision!==generation)return{ready:false,reason:'Your member session changed.'};
   if(!result.ready||!result.ticket||!result.publicId||!result.courseName||!result.policySHA256||!/^[a-f0-9]{64}$/.test(result.policySHA256))return{ready:false,requestUsed:result.requestUsed===true,reason:typeof result.reason==='string'&&result.reason.length<=240?result.reason:'Course-map authorization could not be verified. No automatic download was made.'};
   tickets.set(result.ticket,{publicId:result.publicId,courseName:result.courseName,policySHA256:result.policySHA256,discoveryKey:course.key});return{ready:true,reason:'',ticket:result.ticket};
  },async receive(course:DiscoveryCourse,ticket:string){
   const expected=tickets.get(ticket),revision=generation;if(!bridge||!expected||expected.discoveryKey!==course.key)throw Error('Course-map authorization is unavailable.');tickets.delete(ticket);
   const token=await verify(),value=await bridge.gpsCourseReceive({memberId:host.memberId,accessToken:token,ticket});await verify();
   if(!allowed()||revision!==generation||!value.peerVerified||!value.identityVerified||!Number.isSafeInteger(value.statusUntil)||value.statusUntil<=now()||value.statusUntil>now()+30000)throw Error('Course authorization could not be verified. No automatic retry.');
   const a=value.authority;if(!a||a.acquisition.sourceClass!=='STRACKA_INTERNAL'||a.acquisition.publicId!==expected.publicId||a.acquisition.binding.memberScope!==host.memberId||!reviewValid(a.acquisition,now())||a.courseProof?.policySHA256!==expected.policySHA256)throw Error('Course source could not be verified.');
   let active=true,suspended=false,resuming=false,lifecycle=0,statusUntil=value.statusUntil,flight:Promise<boolean>|null=null;
   const inactive=()=>suspended||host.visibility?.()==='inactive';
   const raw=createCourseOutlineSession(()=>active&&identity()&&(host.foreground()||inactive()&&value.temporaryInactiveAllowed===true)&&now()<statusUntil?a:null,now);
   const session={...raw,read:()=>inactive()||resuming?null:raw.read()};
   if(value.body.length>8388608){session.dispose();throw Error('Course response exceeded its safety bound.');}
   const bytes=utf8Bytes(value.body);try{if(!session.accept(bytes,value.envelope)){session.dispose();throw Error('Course source outlines are unavailable. No automatic retry.');}}finally{bytes.fill(0);}
   let timer:ReturnType<typeof setTimeout>|undefined;
   const expire=()=>{if(timer)clearTimeout(timer);timer=setTimeout(()=>{active=false;session.clear('status-expired');},Math.max(0,Math.min(statusUntil,a.acquisition.displayUntil)-now()));};expire();
   const renew=():Promise<boolean>=>{if(flight)return flight;const started=lifecycle;flight=(async()=>{try{const token=await verify();const status=await bridge.gpsCourseStatus({memberId:host.memberId,accessToken:token,ticket});if(!active)return false;if(started!==lifecycle)return false;if(!allowed()||!status.active||status.publicId!==a.acquisition.publicId||status.policySHA256!==expected.policySHA256||!Number.isSafeInteger(status.validUntil)||status.validUntil<=now()||status.validUntil>now()+30000)throw Error('Status invalid');statusUntil=status.validUntil;expire();return true;}catch{if((started!==lifecycle||inactive())&&identity()&&now()<statusUntil)return false;active=false;session.clear('status-unavailable');return false;}finally{flight=null;}})();return flight;};
   const poll=setInterval(()=>{if(active&&!suspended&&!resuming&&allowed())void renew();},15000);
   onVisibility=async state=>{lifecycle++;if(state==='inactive'){suspended=true;if(!value.temporaryInactiveAllowed||now()>=statusUntil){active=false;session.clear('status-expired');return false;}return true;}suspended=false;resuming=true;if(!active||now()>=statusUntil||now()>=a.acquisition.displayUntil){active=false;session.clear('expiry');return false;}if(flight)await flight;const ok=await renew();resuming=false;return ok&&active;};
   const map:CourseMapSession={session,classification:'STRACKA_INTERNAL',courseName:expected.courseName,coverage:value.coverage?.filter(v=>Number.isSafeInteger(v.holeNumber)&&v.holeNumber>=1&&v.holeNumber<=18&&Number.isSafeInteger(v.sourceChainCount)&&v.sourceChainCount>=0).slice(0,18),holes:()=>suspended||resuming?[]:session.authorizedHoleNumbers(),selectHole:n=>!suspended&&!resuming&&session.selectHole(n),clear:()=>{active=false;clearTimeout(timer);clearInterval(poll);session.clear('end-round');},dispose:()=>{active=false;clearTimeout(timer);clearInterval(poll);session.dispose();}};current=map;return map;
  },visibility:state=>onVisibility?.(state)??Promise.resolve(true),clear,dispose(){clear();disposed=true;},
 };
}
