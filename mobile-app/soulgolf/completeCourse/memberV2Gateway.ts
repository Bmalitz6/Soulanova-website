import AsyncStorage from '@react-native-async-storage/async-storage';
import {decodeGPSBytes} from '../outlinesV1/decode';
import {utf8Bytes} from '../outlinesV1/nativeClient';
import {createCourseOutlineSession} from '../outlinesV1/courseSession';
import {createCourseBrowser} from './browser';
import {reviewedDirectoryBinding} from './reviewedDirectory';
import reviewedCourses from './contracts/reviewed-course-identities.json';
import {normalizeCompleteCourse} from './associationV2/complete-course-normalize.mjs';
import {createCacheViewSession} from '../courseCache/session';
import {createNinePreferences} from '../courseCache/ninePreferences';
import {fullTee,unifiedTeeChoices} from '../courseCache/nines';
import type {NativeCacheView} from '../courseCache/view';
import type {GPSHost} from '../outlinesV1/nativeClient';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import type {CourseGeometryGateway,CourseMapSession,FieldRoundTeeOption} from '../memberCourses/flow';
import type {NormalizedCompleteCourse} from './associationV2/complete-course-normalize.mjs';

type Acquired=Readonly<{body:string;sourceReceipt:string;peerCertificateDERBase64:string;requestId:string;acquiredAt:number;expiresAt:number}>;
type Stored=Readonly<{stored:true;memberId:string;publicId:string;installationScope:string;acquiredAt:number;expiresAt:number;encrypted:true}>;
type Opened=Readonly<{status:'miss'}|({status:'hit';memberId:string;publicId:string;installationScope:string;rawBody:string;requestId:string;acquiredAt:number;expiresAt:number;encrypted:true})>;
export type MemberCourseV2Bridge={
 memberCourseV2Acquire(config:{developmentProjectRef:string;memberId:string;accessToken:string;publicId:string;requestId:string}):Promise<Acquired>;
 memberCourseV2Store(config:{developmentProjectRef:string;memberId:string;publicId:string;requestId:string;body:string;sourceReceipt:string;peerCertificateDERBase64:string}):Promise<Stored>;
 memberCourseV2Open(config:{developmentProjectRef:string;memberId:string;publicId:string}):Promise<Opened>;
 memberCourseV2SendWatch(config:{developmentProjectRef:string;memberId:string;publicId:string;roundId:string;courseId:string;teeId:string;holeNumber:number;sequence:number;hole:Record<string,unknown>}):Promise<{accepted:boolean;reason?:string}>;
};
const project='rhkaerduobytsmezllpe';
const retention=365*24*60*60*1000;
const id=()=>`m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;

function normalize(body:string,publicId:string):NormalizedCompleteCourse{
 const bytes=utf8Bytes(body);
 try{
  const decoded=decodeGPSBytes(bytes),review=(reviewedCourses as Record<string,{bounds:{west:number;east:number;south:number;north:number}}>)[publicId];
  if(!review)throw Error('course identity is not reviewed');
  const sourceGPS=decoded.representation==='compressed-data'?decoded.items:decoded.root.gpsItems;
  const value=normalizeCompleteCourse(decoded.root,Array.isArray(sourceGPS)?sourceGPS:null,{expectedPublicId:publicId,bounds:review.bounds});
  const holes=value.holes.filter(h=>h.holeNumber!==null).map(h=>h.holeNumber);
  if(value.publicId!==publicId||value.coverage.rootIdentities!==18||holes.length!==18||new Set(holes).size!==18||!Array.from({length:18},(_,i)=>i+1).every(n=>holes.includes(n)))throw Error('course hole identity validation failed');
  const selectedNumbers=new Set(value.teeCards.flatMap(card=>card.holes.flatMap(row=>row.canonicalHoleNumber===null?[]:[row.canonicalHoleNumber])));
  if(!Array.from({length:18},(_,i)=>i+1).every(n=>selectedNumbers.has(n))||!value.teeCards.length)throw Error('tee associations are incomplete');
  return value;
 }finally{bytes.fill(0);}
}

function frameFrom(value:{memberId:string;publicId:string;installationScope:string;body:string;requestId:string;acquiredAt:number;expiresAt:number},normalized:NormalizedCompleteCourse,now:number,selection?:NativeCacheView['selection']):NativeCacheView{
 if(!value.installationScope||!Number.isSafeInteger(value.acquiredAt)||value.expiresAt!==value.acquiredAt+retention||value.expiresAt<=now)throw Error('source receipt is expired or incomplete');
 return Object.freeze({schemaVersion:'soulgolf.device-course-cache-view.v1',handle:value.requestId,memberScope:value.memberId,installationScope:value.installationScope,publicId:value.publicId,originalFetchedAt:value.acquiredAt,cacheExpiresAt:value.expiresAt,accessValidUntil:value.expiresAt,normalized,...(selection?{selection}:{})});
}

/** The member V2 route is cache-first and enrollment-profile independent. A cache miss causes one authenticated `/v2/course-once` call; source verification stays native. */
export function createMemberCourseV2Gateway(bridge:MemberCourseV2Bridge,host:GPSHost,readFix?:CourseMapSession['readFix']):CourseGeometryGateway{
 const preferences=createNinePreferences(AsyncStorage,host),tickets=new Map<string,{course:DiscoveryCourse;frame:NativeCacheView}>();
 let disposed=false,generation=0,selected:NativeCacheView|null=null,map:{value:CourseMapSession;renew:(next:NativeCacheView)=>boolean}|null=null,hidden=false;
 let acquisition:{publicId:string;promise:Promise<{frame:NativeCacheView;cacheHit:boolean}>}|null=null;
 const current=()=>!disposed&&host.foreground()&&host.currentMember()===host.memberId;
 const verify=async()=>{if(!current())throw Error('Sign in to open this course.');await host.verifyMember();if(!current())throw Error('Your member session changed.');const token=await host.accessToken();if(!token)throw Error('Sign in to continue.');return token;};
 const mapped=(course:DiscoveryCourse)=>reviewedDirectoryBinding(course);
 const frameFromOpen=(opened:Extract<Opened,{status:'hit'}>)=>{
  if(opened.encrypted!==true||opened.memberId!==host.memberId||!opened.requestId)throw Error('Saved course cache binding is invalid.');
  return frameFrom({memberId:opened.memberId,publicId:opened.publicId,installationScope:opened.installationScope,body:opened.rawBody,requestId:opened.requestId,acquiredAt:opened.acquiredAt,expiresAt:opened.expiresAt},normalize(opened.rawBody,opened.publicId),(host.now??Date.now)());
 };
 const load=async(course:DiscoveryCourse,publicId:string,requestId:string):Promise<{frame:NativeCacheView;cacheHit:boolean}>=>{
  const accessToken=await verify();
  try{
   const saved=await bridge.memberCourseV2Open({developmentProjectRef:project,memberId:host.memberId,publicId});
   if(saved.status==='hit'){
    const frame=frameFromOpen(saved);await verify();if(frame.memberScope!==host.memberId||frame.publicId!==publicId||frame.cacheExpiresAt<=(host.now??Date.now)())throw Error('Saved course binding changed.');
    return{frame,cacheHit:true};
   }
  }catch{/* An unreadable or expired cache is a cache miss; acquisition is separately authenticated and atomic. */}
  const received=await bridge.memberCourseV2Acquire({developmentProjectRef:project,memberId:host.memberId,accessToken,publicId,requestId});
  await verify();
  if(received.requestId!==requestId)throw Error('The course response did not match its request.');
  const normalized=normalize(received.body,publicId);
  const stored=await bridge.memberCourseV2Store({developmentProjectRef:project,memberId:host.memberId,publicId,requestId:received.requestId,body:received.body,sourceReceipt:received.sourceReceipt,peerCertificateDERBase64:received.peerCertificateDERBase64});
  await verify();
  if(stored.stored!==true||stored.encrypted!==true||stored.memberId!==host.memberId||stored.publicId!==publicId||stored.acquiredAt!==received.acquiredAt||stored.expiresAt!==received.expiresAt)throw Error('The verified course could not be saved securely. Your previous course cache remains unchanged.');
  const frame=frameFrom({memberId:stored.memberId,publicId:stored.publicId,installationScope:stored.installationScope,body:received.body,requestId:received.requestId,acquiredAt:stored.acquiredAt,expiresAt:stored.expiresAt},normalized,(host.now??Date.now)());
  return{frame,cacheHit:false};
 };
 const bind=(initial:NativeCacheView)=>{
  let frame=initial;
  const raw=createCacheViewSession(frame,()=>current()?{member:host.memberId,installation:frame.installationScope}:null,host.now??Date.now,selection=>{
   // Scorecard/tee choices are member preferences only; licensed source bytes remain in encrypted native cache.
   if(selection.fullTeeSelected)void preferences.clear(frame).catch(()=>{});
   else if(selection.courseId!==undefined&&selection.frontTeeId!==undefined&&selection.backTeeId!==undefined)void preferences.save(frame,{courseId:selection.courseId,frontTeeId:selection.frontTeeId,backTeeId:selection.backTeeId}).catch(()=>{});
  });
  const complete=createCourseBrowser(raw,()=>!hidden),outline=createCourseOutlineSession(()=>null,host.now??Date.now);
  const fieldRoundOptions=():FieldRoundTeeOption[]=>{
   if(hidden||!current()||frame.memberScope!==host.memberId||frame.normalized.publicId!==frame.publicId||(host.now??Date.now)()>=Math.min(frame.cacheExpiresAt,frame.accessValidUntil))return[];
   const out:FieldRoundTeeOption[]=[];
   for(const courseId of new Set(frame.normalized.teeCards.map(card=>card.courseId))){
    const cards=frame.normalized.teeCards.filter(card=>card.courseId===courseId);
    for(const card of cards.filter(fullTee))out.push({publicId:frame.publicId as '2XS4FGGP'|'2FYFPX7Z',courseId,courseName:card.courseName??frame.normalized.name??'Course',teeId:card.teeId,teeName:card.teeName??'Tee',pars:Array.from({length:18},(_,i)=>card.holes.find(h=>h.canonicalHoleNumber===i+1)?.facts.par?.value??null)});
    for(const pair of unifiedTeeChoices(frame.normalized,courseId,frame.originalFetchedAt)){
     const rows=[...cards.find(c=>c.teeId===pair.frontTeeId)!.holes,...cards.find(c=>c.teeId===pair.backTeeId)!.holes];
     if(Array.from({length:18},(_,i)=>i+1).some(n=>rows.filter(h=>h.canonicalHoleNumber===n).length!==1))continue;
     out.push({publicId:frame.publicId as '2XS4FGGP'|'2FYFPX7Z',courseId,courseName:frame.normalized.name??'Course',teeId:pair.frontTeeId,backTeeId:pair.backTeeId,teeName:pair.name,pars:Array.from({length:18},(_,i)=>rows.find(h=>h.canonicalHoleNumber===i+1)?.facts.par?.value??null)});
    }
   }
   return out;
  };
  const value:CourseMapSession={complete,session:outline,classification:'STRACKA_INTERNAL',courseName:frame.normalized.name??'Course',readFix,fieldRoundOptions,holes:()=>[...(complete.read()?.holeNumbers??[])],selectHole:n=>!hidden&&complete.selectHole(n),clear(){complete.clear('END_ROUND');outline.clear('end-round');},dispose(){complete.dispose();outline.dispose();}};
  return{value,renew:(next:NativeCacheView)=>{const previous=frame;frame=next;const accepted=raw.renew(next);if(!accepted)frame=previous;return accepted;}};
 };
 return{
  customerReceive:true,
  selectionIdentity(course){const identity=mapped(course);return identity?`reviewed-directory:${identity.publicId}`:null;},
  async prepareForCourseSelection(){await verify();return true;},
  async readiness(course){
   const binding=mapped(course);if(!binding)return{ready:false,reason:'This directory entry is not linked to a verified course record.'};
   await verify();const generationAtStart=generation;
   if(acquisition&&acquisition.publicId!==binding.publicId)return{ready:false,reason:'Another course request is still finishing. Please wait a moment.'};
   if(!acquisition){const promise=load(course,binding.publicId,id());const entry={publicId:binding.publicId,promise};acquisition=entry;void promise.finally(()=>{if(acquisition===entry)acquisition=null;}).catch(()=>{});}
   const pending=acquisition;
   if(!pending)return{ready:false,reason:'Course details are temporarily unavailable.'};
   let result:{frame:NativeCacheView;cacheHit:boolean};
   try{result=await pending.promise;}catch(error){return{ready:false,reason:error instanceof Error?error.message:'Course details are temporarily unavailable.'};}
   if(generationAtStart!==generation||!current()||result.frame.publicId!==binding.publicId||result.frame.memberScope!==host.memberId)return{ready:false,reason:'Your member session changed.'};
   const ticket=`member-v2:${result.frame.handle}:${generation}`;tickets.set(ticket,{course,frame:result.frame});
   return{ready:true,ticket,reason:result.cacheHit?'Saved course details are ready.':'Course details are ready.'};
  },
  async receive(course,ticket){const item=tickets.get(ticket);if(!item||item.course!==course||!current())throw Error('Course access is unavailable.');tickets.delete(ticket);const prepared=await preferences.read(item.frame).catch(()=>null);const frame=prepared?{...item.frame,roundSelection:prepared}:item.frame;const restored=bind(frame);selected=frame;map?.value.dispose();map=restored;hidden=false;return restored.value;},
  async visibility(state){if(!selected)return true;if(state==='inactive'){hidden=true;return true;}try{await verify();const opened=await bridge.memberCourseV2Open({developmentProjectRef:project,memberId:host.memberId,publicId:selected.publicId});if(opened.status!=='hit')throw Error();const refreshed=frameFromOpen(opened);if(refreshed.memberScope!==selected.memberScope||refreshed.installationScope!==selected.installationScope||refreshed.originalFetchedAt!==selected.originalFetchedAt||refreshed.cacheExpiresAt!==selected.cacheExpiresAt||!map||!map.renew(refreshed))throw Error();selected=refreshed;hidden=false;return true;}catch{hidden=true;map?.value.complete?.clear('CACHE_READ_SUSPENDED');return false;}},
  clear(){generation++;tickets.clear();hidden=true;map?.value.dispose();map=null;selected=null;},
  dispose(){disposed=true;generation++;tickets.clear();hidden=true;map?.value.dispose();map=null;selected=null;},
 };
}
