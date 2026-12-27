import {createFlyoverVisits} from './satellite/holeFlyover';
import { pairMapForHole, type PairMap, golfbertPreviewCourse, golfbertTeeLabel, plausibleMapReference, readGolfbertHoleWithMapFallback, type readGolfbertPreviewHole, retryableGolfbertMapError } from './satellite/golfbertPreview';
import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Alert,AppState,Keyboard,NativeEventEmitter,NativeModules,Pressable,ScrollView,Text,TextInput,View} from 'react-native';
import {riverbendGolfbertAerial,riverbendGolfbertCourseId} from './satellite/riverbendGolfbertSandbox';
import type {OwnerExportLayout} from './satellite/ownerExportLayout';
import type {GolfFixReader} from './satellite/useHoleGPS';
import {distanceMeters} from './canonical/src/domain/golf';
import {openGolfAttribution} from './canonical/src/data/openGolf';
import {nearestMappedEdge} from './satellite/hazardDistances';
import {ScorecardHoleAerial} from './satellite/ScorecardHoleAerial';
import type {DiscoveryCourse} from './canonical/src/domain/teeTimes/types';
import {openGolfCourseIdFromKey,useOpenGolfHoleDiagrams} from './satellite/openGolfHoleDiagrams';
import {initialGolfbertWatchMap,manualWatchHoleImage,manualWatchLayoutImage,prepareManualWatchGolfbertImages,prepareNationalWatchImages,type ManualWatchMap} from './satellite/manualWatchHoleImage';
import {readOsmHoleLayouts} from './satellite/osmHoleLayouts';
import {reviewedRoundAerial} from './satellite/reviewedRoundAerials';
import {saveRoundMapReferences,useSavedRoundMaps} from './satellite/savedRoundMaps';
import {GolfCoreSourceLink} from './GolfCoreSourceLink';
import {clubScorecardAttribution} from './satellite/reviewedClubScorecards';
import type {ReviewedHoleThumbnails} from './satellite/reviewedHoleThumbnails';
import type {DeliveredGroup} from './realCourseOutline';
import type {FieldRoundTeeOption} from './memberCourses/flow';
import {fieldRoundHoleCount,fieldRoundIsFullyScored,fieldRoundNextHole,fieldRoundTotals,isGreenInRegulation,newFieldRound,newUnmappedCourseRound,newLocalCourseRound,type LocalCourseCard,completeLocalFieldRound,mergeRoundEvents,replaceFieldHole,upsertFieldRound,type FieldHole,type FieldRound} from './fieldRound';
import {isPhoneRoundServerReady,makePhoneRoundEvent,queuePhoneRoundEvent,type RoundSyncResult,type CloudRoundHistory,reconcileAcceptedPhoneEvents,reconcileAcceptedPhoneEventIds} from './roundSync';
import {activatePhoneRoundAtHole,applyManualWatchScore,currentMemberPhoneRound,fieldRoundCurrentHole,mergeManualWatchScorecards,phoneRoundSetAfterWrite,queuePhoneRoundScore,readMemberPhoneRounds,readPairedManualWatchScorecards,reconcileManualWatchHistory,saveManualHoleBeforeAdvance,writeAndVerifyPhoneFieldRounds} from './phoneRoundStorage';
import {newCourseRequestId} from './completeCourse/memberCourseDiscovery';
import {visibleCloudRounds} from './roundDeletion';
import {parseHoleScoreDraft,parsePuttFeet,sanitizeScoreDraft} from './scoreInput';
import {QuickHoleEntry,QuickRoundScorecard,quickRoundScoringEnabled,type QuickScorePatch} from './QuickRoundScoring';
import {colors,spacing,typography} from '../design/tokens';
import {devicePhoneRoundStorage as encryptedRounds,scoreStorageDevice} from './phoneRoundNativeStorage';
import {useManualRoundAccountSync} from './useManualRoundAccountSync';
import type {Club} from './canonical/src/domain/types';
import {ShotTracker} from './ShotTracker';
import {recoverWatchShots,shotHistoryAvailable} from './shotHistory';
import {shotClubs} from './shotTracking';

const nowISO=()=>new Date().toISOString();
const timestampNow=()=>Date.now();
const emptyMapRoutes: readonly PairMap[] = [];
const newRoundId=(publicId:string)=>`round-${publicId}-${Date.now()}-${Math.random().toString(36).slice(2,10)}`;
const groupIsCurrent=(group:DeliveredGroup|null|undefined)=>!!group&&group.expiresAt>Date.now();
const completedDate=(value:string)=>new Date(value).toLocaleDateString();
type TeeOption=FieldRoundTeeOption;
type SyncStatus=string;
const accountAcknowledged=(_revision:number):SyncStatus=>'Your round is synced to your Soulanova account.';
const localSaved=`Saved on this ${scoreStorageDevice}.`;
const accountSyncPending=`Saved on this ${scoreStorageDevice}. Account sync is pending.`;
const syncUnavailable=`Account sync is unavailable. Your round remains saved on this ${scoreStorageDevice}.`;
function syncFailureStatus(reason:RoundSyncResult['reason']):SyncStatus{
 if(reason==='account-changed')return 'Your account changed. Sign in again to sync this round.';
 if(reason==='unauthorized')return 'Your session needs attention. Sign in again to sync this round.';
 if(reason==='conflict')return 'Your account copy changed. Your scores are safe on this iPhone; refresh before syncing again.';
 return syncUnavailable;
}
function logSyncFailure(stage:string,reason:RoundSyncResult['reason'],httpStatus?:number){if(__DEV__)console.info('[SoulGolf] round sync result',{stage,reason:reason??'unspecified',...(Number.isInteger(httpStatus)?{httpStatus}:{})});}
const roundHistory=(rows:readonly FieldRound[])=>{const completed=rows.filter(r=>!r.deletion&&r.completedAt),values=completed.map(fieldRoundTotals);return{completed,averageStrokes:completed.length?Math.round(values.reduce((n,v)=>n+v.strokes,0)/completed.length*10)/10:null,averageToPar:completed.length&&values.every(v=>v.relativeToPar!==null)?Math.round(values.reduce((n,v)=>n+(v.relativeToPar??0),0)/completed.length*10)/10:null};};
function Action({title,onPress,disabled=false}:{title:string;onPress:()=>void;disabled?:boolean}){return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={{minHeight:48,justifyContent:'center',paddingHorizontal:14,borderRadius:14,backgroundColor:disabled?colors.mist:colors.forest,marginVertical:5,opacity:disabled ? 0.7 : 1}}><Text style={{...typography.action,color:disabled?colors.muted:colors.onDark,textAlign:'center'}}>{title}</Text></Pressable>;}
function Field({label,value,onChange,keyboardType='numeric',placeholder=''}:{label:string;value:string;onChange:(v:string)=>void;keyboardType?:'numeric'|'default';placeholder?:string}){return <View style={{flex:1,minWidth:90,margin:4}}><Text style={{...typography.caption,color:colors.muted}}>{label}</Text><TextInput accessibilityLabel={label} keyboardType={keyboardType} maxLength={keyboardType==='numeric'?2:undefined} value={value} placeholder={placeholder} onChangeText={onChange} style={{minHeight:46,borderWidth:1,borderColor:colors.controlBorder,borderRadius:10,paddingHorizontal:10,color:colors.ink,backgroundColor:colors.onDark}}/></View>;}
function ButtonGroup({values,onSelect,selected}:{values:string[];onSelect:(v:string)=>void;selected:string}){return <View style={{flexDirection:'row',flexWrap:'wrap'}}>{values.map(v=><Pressable key={v} accessibilityRole="button" accessibilityState={{selected:v===selected}} onPress={()=>onSelect(v)} style={{minHeight:44,minWidth:68,justifyContent:'center',padding:8,margin:3,borderRadius:10,backgroundColor:selected===v?colors.forest:colors.mist}}><Text style={{color:selected===v?colors.onDark:colors.ink,textAlign:'center'}}>{v}</Text></Pressable>)}</View>;}
export function PhoneFieldScoring({manualOnly=false,inlineBackLabel,localCourseCard,localHoleLayout,localMapCourseId,localMapRoutes,reviewedHoleImages,areaCourse,onSavedHoleAdvance,startOnMap=false,requestedLocalHoleCount,requestedLocalStartHole,requestedLocalAction='score',requestedLocalTeeConfirmed=true,initialManualCourseName,readFix,trackingClubs,onMapFocus,onHolePreview,readRecentHolePreview,memberId,currentMember,memberSessionCurrent,group,readCachedTeeOptions,syncRound,startRound,loadRoundHistory,onRoundIdentity,onResumeRequested,onResumeRound,onRoundRestored,onCompletedResume,initialRoundId,editSavedRound=false,onExit}:{manualOnly?:boolean;inlineBackLabel?:string;requestedLocalHoleCount?:9|18;requestedLocalStartHole?:number;requestedLocalAction?:'score'|'shot';requestedLocalTeeConfirmed?:boolean;localCourseCard?:LocalCourseCard;localHoleLayout?:OwnerExportLayout;localMapCourseId?:string;localMapRoutes?:readonly PairMap[];reviewedHoleImages?:ReviewedHoleThumbnails;areaCourse?:DiscoveryCourse;onSavedHoleAdvance?:(nextHole:number)=>void;startOnMap?:boolean;initialManualCourseName?:string;readFix?:GolfFixReader;trackingClubs?:readonly Club[];onMapFocus?:(active:boolean)=>void;readRecentHolePreview?:(courseId:string|number,hole:number,tee?:string)=>Awaited<ReturnType<typeof readGolfbertPreviewHole>>|undefined;onHolePreview?:(courseId:string|number,hole:number,data:Awaited<ReturnType<typeof readGolfbertPreviewHole>>,teeSpecific:boolean)=>void;memberId:string;currentMember:()=>string|null;memberSessionCurrent:()=>boolean;group:DeliveredGroup|null;readCachedTeeOptions?:()=>FieldRoundTeeOption[];syncRound?:(round:FieldRound,currentHole:number)=>Promise<RoundSyncResult>;startRound?:(round:FieldRound,currentHole:number)=>Promise<RoundSyncResult>;loadRoundHistory?:()=>Promise<{ok:true;value:CloudRoundHistory}|{ok:false;reason:RoundSyncResult['reason']}>;onRoundIdentity?:(value:{memberId:string;roundId:string;publicId:string;courseId:string|number;teeId:string|number;backTeeId?:string|number;courseName:string;hole:number;par:number|null;serverReady?:boolean;serverRevision?:number}|null)=>void;onResumeRequested?:(round:FieldRound)=>void;onResumeRound?:()=>void;onRoundRestored?:(round:FieldRound,hole:number)=>void;onCompletedResume?:(round:FieldRound)=>void;watchDeliveryStatus?:string;initialRoundId?:string;editSavedRound?:boolean;onExit:()=>void}){
 const [rounds,setRounds]=useState<FieldRound[]>([]),[round,setRound]=useState<FieldRound|null>(null),[currentIndex,setCurrentIndex]=useState(0),[puttFeetDraft,setPuttFeetDraft]=useState(''),[scoreDraft,setScoreDraft]=useState<{scope:string;strokes:string;putts:string;penalties:string;bunkerShots:string}>({scope:'',strokes:'',putts:'',penalties:'',bunkerShots:''}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[ready,setReady]=useState(false),[readAttempt,setReadAttempt]=useState(0),[initialResumeState,setInitialResumeState]=useState<'idle'|'loading'|'failed'>('idle'),[initialResumeAttempt,setInitialResumeAttempt]=useState(0),[syncStatus,setSyncStatus]=useState<SyncStatus>(localSaved),[cloudHistory,setCloudHistory]=useState<{memberId:string;value:CloudRoundHistory}|null>(null);
 const [manualCourseName,setManualCourseName]=useState(initialManualCourseName??'');
 const [,setLayoutClock]=useState(Date.now);
 const layoutExpiresAt=localHoleLayout?.expiresAt;
 useEffect(()=>{
  if(layoutExpiresAt===undefined)return;
  const remaining=layoutExpiresAt-Date.now();
  if(remaining<=0)return;
  const timer=setTimeout(()=>setLayoutClock(Date.now()),remaining);
  return()=>clearTimeout(timer);
 },[layoutExpiresAt]);
 const visibleLayout=layoutExpiresAt===undefined||layoutExpiresAt>Date.now()?localHoleLayout:undefined;
 const layoutKey=localHoleLayout?.directoryKey;
 const verifiedManualCourseKey=layoutKey??(areaCourse?.name===initialManualCourseName?areaCourse?.key:undefined);
 const mappedManualCourseKey=verifiedManualCourseKey&&verifiedManualCourseKey.length<=150&&manualCourseName===initialManualCourseName
  ?verifiedManualCourseKey:undefined;
 const roundsRef=useRef<FieldRound[]>([]),roundRef=useRef<FieldRound|null>(null),writeQueue=useRef(Promise.resolve()),syncLock=useRef(false),indexRef=useRef(0),initialResumeStarted=useRef<string|null>(null),roundsLoaded=useRef(false),manualStartInProgress=useRef(false);
 useEffect(()=>{let live=true;if(!loadRoundHistory||currentMember()!==memberId||!memberSessionCurrent())return()=>{live=false;};void loadRoundHistory().then(result=>{if(live&&result.ok&&currentMember()===memberId&&memberSessionCurrent())setCloudHistory({memberId,value:result.value});}).catch(()=>{});return()=>{live=false;};},[loadRoundHistory,currentMember,memberId,memberSessionCurrent]);
 const roundHole=(value:FieldRound)=>fieldRoundCurrentHole(value);
 const accountRoundCurrent=useCallback(()=>currentMember()===memberId&&memberSessionCurrent(),[currentMember,memberId,memberSessionCurrent]);
 const [shotTarget,setShotTarget]=useState<{roundId:string;hole:number}|null>(null);
 const shotCurrent=useCallback(()=>!!shotTarget&&accountRoundCurrent()&&roundRef.current?.id===shotTarget.roundId&&
   !roundRef.current?.completedAt&&!roundRef.current?.deletion&&indexRef.current+1===shotTarget.hole,[accountRoundCurrent,shotTarget]);
 const trackingClubList=useMemo(()=>shotClubs(trackingClubs),[trackingClubs]);
 const openShotTracking=()=>{
  const active=roundRef.current;
  if(shotHistoryAvailable&&active&&!active.completedAt&&!active.deletion&&accountRoundCurrent())
   setShotTarget({roundId:active.id,hole:indexRef.current+1});
 };
 const initialShotOpened=useRef(false);
 useEffect(()=>{
  if(requestedLocalAction!=='shot'||!shotHistoryAvailable||initialShotOpened.current||!ready||!round||
   round.completedAt||round.deletion||!accountRoundCurrent())return;
  const selectedHole=round.holes[currentIndex]?.number;
  if(!selectedHole||(requestedLocalStartHole!==undefined&&selectedHole!==requestedLocalStartHole))return;
  initialShotOpened.current=true;
  setShotTarget({roundId:round.id,hole:selectedHole});
 },[requestedLocalAction,requestedLocalStartHole,ready,round,currentIndex,accountRoundCurrent]);
 const manualAccountStatus=useManualRoundAccountSync(memberId,rounds,accountRoundCurrent);
 const manualAccountSaved=round?manualAccountStatus(round):null;
 const scoreSaveStatus=manualAccountSaved===true?'Saved to your Soulanova account.':manualAccountSaved===false?accountSyncPending:syncStatus;
 const setActiveRound=useCallback((value:FieldRound|null)=>{const current=value&&!value.deletion&&!value.completedAt?{...value,isActive:true,currentHole:Math.max(1,Math.min(fieldRoundHoleCount(value),value.currentHole??indexRef.current+1))}:value;roundRef.current=current;setRound(current);if(current&&!current.deletion&&!current.completedAt&&current.publicId){const nextHole=roundHole(current);onRoundIdentity?.({memberId,roundId:current.id,publicId:current.publicId,courseId:current.courseId,teeId:current.teeId,backTeeId:current.backTeeId,courseName:current.courseName,hole:nextHole,par:current.holes[nextHole-1]?.par??null,serverReady:isPhoneRoundServerReady(current),serverRevision:current.serverRevision});}else onRoundIdentity?.(null);},[memberId,onRoundIdentity]);
 const persist=useCallback(async(next:FieldRound[]|((current:FieldRound[])=>FieldRound[]))=>{setBusy(true);setError('');const operation=writeQueue.current.catch(()=>{}).then(async()=>{const current=roundsRef.current;const rows=typeof next==='function'?next(current):next;if(rows===current)return true;const verified=await writeAndVerifyPhoneFieldRounds(encryptedRounds,memberId,rows,()=>currentMember()===memberId&&memberSessionCurrent(),current);roundsRef.current=verified;setRounds(verified);return true;});writeQueue.current=operation.then(()=>{},()=>{});try{return await operation;}catch(e){setError(e instanceof Error?e.message:'Encrypted score save failed. The hole did not advance; keep this screen open and retry.');return false;}finally{setBusy(false);}},[currentMember,memberId,memberSessionCurrent]);
 const selectHole=useCallback(async(nextIndex:number,source:FieldRound|null=roundRef.current)=>{const safe=Math.max(0,Math.min((source?fieldRoundHoleCount(source):18)-1,nextIndex)),holeNumber=safe+1;if(source&&!source.completedAt&&!source.deletion&&source.memberId===memberId&&currentMember()===memberId&&memberSessionCurrent()){try{const rows=activatePhoneRoundAtHole(upsertFieldRound(roundsRef.current,source,memberId),source.id,holeNumber);if(!(await persist(rows))){setError('The selected hole could not be saved securely. Your scores remain unchanged; keep this round open and try again.');return false;}const positioned=roundsRef.current.find(value=>value.id===source.id)??rows.find(value=>value.id===source.id)!;roundRef.current=positioned;setRound(positioned);if(positioned.publicId)onRoundIdentity?.({memberId,roundId:positioned.id,publicId:positioned.publicId,courseId:positioned.courseId,teeId:positioned.teeId,backTeeId:positioned.backTeeId,courseName:positioned.courseName,hole:holeNumber,par:positioned.holes[safe]?.par??null,serverReady:isPhoneRoundServerReady(positioned),serverRevision:positioned.serverRevision});}catch{setError('The selected hole could not be saved securely. Your scores remain unchanged; keep this round open and try again.');return false;}}indexRef.current=safe;setCurrentIndex(safe);setPuttFeetDraft((source?.holes[safe]?.puttFeet??[]).join(', '));return true;},[currentMember,memberId,memberSessionCurrent,onRoundIdentity,persist]);
 useEffect(()=>{
  let live=true;
  roundsLoaded.current=false;
  void readMemberPhoneRounds(encryptedRounds,{memberId,currentMember,sessionCurrent:memberSessionCurrent})
   .then(restored=>{
    if(!live)return;
    roundsRef.current=restored;
    roundsLoaded.current=true;
    setRounds(restored);
    setReady(true);
   })
   .catch(e=>{
    if(!live)return;
    setError(e instanceof Error?e.message:'Scorecard unavailable.');
    setReady(true);
   });
  return()=>{live=false;roundsLoaded.current=false;};
 },[memberId,currentMember,memberSessionCurrent,onRoundIdentity,readAttempt]);
 const persistAndSet=useCallback(async(next:FieldRound)=>{const editingCompleted=editSavedRound&&!!next.completedAt;const normalized=editingCompleted?upsertFieldRound(roundsRef.current,next,memberId):phoneRoundSetAfterWrite(roundsRef.current,next,memberId);if(!(await persist(normalized)))return false;const saved=roundsRef.current.find(value=>value.id===next.id)??next;roundRef.current=saved;setRound(saved);if(!saved.deletion&&!saved.completedAt&&saved.publicId){const nextHole=roundHole(saved);onRoundIdentity?.({memberId,roundId:saved.id,publicId:saved.publicId,courseId:saved.courseId,teeId:saved.teeId,backTeeId:saved.backTeeId,courseName:saved.courseName,hole:nextHole,par:saved.holes[nextHole-1]?.par??null,serverReady:isPhoneRoundServerReady(saved),serverRevision:saved.serverRevision});}else if(!editingCompleted)onRoundIdentity?.(null);return true;},[editSavedRound,memberId,onRoundIdentity,persist]);
 const update=(patch:Partial<FieldHole>)=>{const current=roundRef.current;if(!current)return;const next=replaceFieldHole(current,indexRef.current,patch);setActiveRound(next);void persistAndSet(next);};
 const readJournal=useCallback(async(value:FieldRound)=>{if(!encryptedRounds?.readPhoneRoundEvents||!value.publicId)return value;const result=await encryptedRounds.readPhoneRoundEvents({memberScope:memberId,roundId:value.id});if(result.roundId!==value.id||currentMember()!==memberId||!memberSessionCurrent())throw Error('Round journal account binding changed.');return mergeRoundEvents(value,result.events);},[currentMember,memberId,memberSessionCurrent]);
 const syncPending=useCallback(async(value?:FieldRound,currentHole?:number)=>{const original=value??roundRef.current;if(!original||original.deletion||!original.pendingEvents?.length||syncLock.current)return false;syncLock.current=true;setSyncStatus('Syncing with your account…');try{if(currentMember()!==memberId||!memberSessionCurrent()){setSyncStatus(syncFailureStatus('account-changed'));logSyncFailure('session','account-changed');return false;}const journaled=await readJournal(original);let latest=roundRef.current?.id===original.id?roundRef.current:original;if(JSON.stringify(journaled.pendingEvents)!==JSON.stringify(original.pendingEvents)){const withJournal=mergeRoundEvents(latest,journaled.pendingEvents??[]);if(!(await persistAndSet(withJournal)))return false;latest=roundRef.current??withJournal;}const submitted=(journaled.pendingEvents??[]).slice(0,64),submittedIds=submitted.map(event=>event.id);if(!submitted.length){setSyncStatus(localSaved);return true;}const syncSnapshot={...journaled,pendingEvents:submitted};const result=syncRound?await syncRound(syncSnapshot,currentHole??roundHole(syncSnapshot)):{ok:false,reason:'not-configured' as const};if(!result.ok){setSyncStatus(syncFailureStatus(result.reason));logSyncFailure('score-sync',result.reason,result.httpStatus);return false;}if(currentMember()!==memberId||!memberSessionCurrent()){setSyncStatus(syncFailureStatus('account-changed'));logSyncFailure('acknowledgement','account-changed');return false;}latest=roundRef.current?.id===original.id?roundRef.current:latest;const acknowledged=result.acceptedEventIds?reconcileAcceptedPhoneEventIds(latest,result.acceptedEventIds,result.revision??latest.serverRevision??0,submittedIds):reconcileAcceptedPhoneEvents(latest,result.acceptedEvents??0,result.revision??latest.serverRevision??0,submittedIds);if(!(await persistAndSet(acknowledged)))return false;setSyncStatus(acknowledged.pendingEvents?.length?accountSyncPending:accountAcknowledged(acknowledged.serverRevision??result.revision??0));if(!acknowledged.pendingEvents?.length&&loadRoundHistory){const history=await loadRoundHistory();if(history.ok&&currentMember()===memberId&&memberSessionCurrent())setCloudHistory({memberId,value:history.value});}return true;}catch{setSyncStatus(syncUnavailable);logSyncFailure('score-sync','unavailable');return false;}finally{syncLock.current=false;}},[memberId,currentMember,memberSessionCurrent,syncRound,loadRoundHistory,readJournal,persistAndSet]);
 const recordScoreEvent=async(value:FieldRound,holeNumber:number)=>{if(!value.publicId)return value;let candidate=queuePhoneRoundScore(value,holeNumber-1,timestampNow());const event=candidate.pendingEvents?.at(-1);if(!event)throw Error('This hole does not contain a valid score to save.');if(!(await persistAndSet(candidate)))throw Error('The score remains on screen but could not be verified in encrypted storage.');setSyncStatus(accountSyncPending);if(encryptedRounds?.appendPhoneRoundEvent)try{const result=await encryptedRounds.appendPhoneRoundEvent({memberScope:memberId,event});if(!result.saved||result.memberScope!==memberId||result.roundId!==value.id)throw Error('Native score event binding changed.');const latest=roundRef.current?.id===value.id?roundRef.current:candidate;candidate=mergeRoundEvents(latest,result.events);if(JSON.stringify(candidate.pendingEvents)!==JSON.stringify(latest.pendingEvents))await persistAndSet(candidate);else candidate=latest;}catch{/* The durable local queue remains authoritative for recovery. */}return candidate;};
 const recordEndEvent=async(value:FieldRound)=>{if(value.completedAt)return value;if(!value.publicId){const completed=completeLocalFieldRound(value);if(!(await persistAndSet(completed)))throw Error('The manual round completion could not be verified in encrypted storage.');setSyncStatus(localSaved);return completed;}const sequence=Math.max(value.nextSequence??2,...(value.pendingEvents??[]).filter(e=>e.sequence%2===0).map(e=>e.sequence+2)),event=makePhoneRoundEvent(value,fieldRoundHoleCount(value),'endRound',timestampNow(),sequence);if(!event)throw Error('Round completion event could not be prepared.');let next=queuePhoneRoundEvent(value,event);next={...next,completedAt:nowISO(),updatedAt:nowISO()};if(!(await persistAndSet(next)))throw Error('The completed round could not be verified in encrypted storage.');if(encryptedRounds?.appendPhoneRoundEvent)try{const result=await encryptedRounds.appendPhoneRoundEvent({memberScope:memberId,event});if(result.saved&&result.memberScope===memberId&&result.roundId===value.id){const latest=roundRef.current?.id===value.id?roundRef.current:next,merged=mergeRoundEvents(latest,result.events);if(JSON.stringify(merged.pendingEvents)!==JSON.stringify(latest.pendingEvents)||JSON.stringify(merged.holes)!==JSON.stringify(latest.holes)){if(await persistAndSet(merged))next=merged;else next=latest;}else next=latest;}}catch{/* The encrypted round queue remains recoverable when offline. */}setSyncStatus(accountSyncPending);return next;};
 const roundsState=rounds,active=currentMemberPhoneRound(roundsState),manualActive=manualOnly&&active?.publicId?null:active,index=currentIndex,hole=round?.holes[index],totals=round?fieldRoundTotals(round):null,history=roundHistory(roundsState),visibleCloudHistory=cloudHistory?.memberId===memberId?visibleCloudRounds(cloudHistory.value.rounds,roundsState,memberId):[],scoreInputScope=round&&hole?`${round.id}:${hole.number}`:'',scoreInputs=scoreDraft.scope===scoreInputScope?scoreDraft:{scope:scoreInputScope,strokes:hole?.strokes===null||!hole?'':String(hole.strokes),putts:hole?.putts===null||!hole?'':String(hole.putts),penalties:hole?String(hole.penalties):'0',bunkerShots:hole?String(hole.bunkerShots):'0'};
 const cachedOptions=readCachedTeeOptions?.()??[];
 const teeOptions:TeeOption[]=manualOnly?[]:groupIsCurrent(group)&&group?.sourceClass==='STRACKA_INTERNAL'?group.courses.flatMap(course=>course.tees.filter(tee=>tee.holes.length===18&&tee.holes.every((h,i)=>h.number===i+1)).map(tee=>({publicId:group.publicId,courseId:course.id,courseName:course.name,teeId:tee.id,teeName:tee.name,pars:tee.holes.map(h=>h.par)}))):cachedOptions;
 const start=async(option:TeeOption,holesToPlay:9|18,currentHole=1)=>{const cached=cachedOptions.some(value=>value.publicId===option.publicId&&value.courseId===option.courseId&&value.teeId===option.teeId);if(!cached&&(!groupIsCurrent(group)||group?.sourceClass!=='STRACKA_INTERNAL')){setError('A current verified course card is required. No new course request was made.');return;}if(!option.publicId||currentMember()!==memberId||!memberSessionCurrent()){setError('Verify your Soulanova account and saved course access to start.');return;}const value=newFieldRound({id:newRoundId(option.publicId),memberId,publicId:option.publicId,courseId:option.courseId,courseName:option.courseName,teeId:option.teeId,backTeeId:option.backTeeId,teeName:option.teeName,pars:option.pars,holesToPlay,currentHole}),rows=activatePhoneRoundAtHole(upsertFieldRound(roundsRef.current,value,memberId),value.id,currentHole);if(await persist(rows)){if(!(await selectHole(currentHole-1,value)))return;setActiveRound(roundRef.current??value);setSyncStatus(localSaved);if(startRound){const result=await startRound(value,currentHole);if(result.ok){const registered={...value,serverRevision:result.revision??0,sync:'saved' as const};if(await persistAndSet(registered)){setSyncStatus(accountAcknowledged(result.revision??0));return;}}else{setSyncStatus(syncFailureStatus(result.reason));logSyncFailure('round-start',result.reason,result.httpStatus);return;}}setSyncStatus(accountSyncPending);}};
 const startManual=useCallback(async function startManual(holesToPlay:9|18,confirmed=false){
  if(busy||!roundsLoaded.current||manualStartInProgress.current)return;
  if(active&&!confirmed){
   Alert.alert('Start a separate round?','Your active round and its scores stay in Your Rounds.',[
    {text:'Cancel',style:'cancel'},{text:'Start round',onPress:()=>void startManual(holesToPlay,true)},
   ]);
   return;
  }
  if(currentMember()!==memberId||!memberSessionCurrent()){setError('Verify your Soulanova account to start a manual round.');return;}
  manualStartInProgress.current=true;
  try{
   const startingHole=requestedLocalStartHole&&requestedLocalStartHole<=holesToPlay?requestedLocalStartHole:1;
   const newRound=localCourseCard
    ?newLocalCourseRound(memberId,localCourseCard,holesToPlay,startingHole)
    :newUnmappedCourseRound(memberId,holesToPlay,manualCourseName,mappedManualCourseKey);
   const localMaps=localCourseCard||mappedManualCourseKey
    ?saveRoundMapReferences(newRound.courseId,localMapCourseId,localMapRoutes,reviewedHoleImages,visibleLayout):undefined;
   const value=localMaps?{...newRound,localMaps}:newRound;
   const rows=activatePhoneRoundAtHole(upsertFieldRound(roundsRef.current,value,memberId),value.id,startingHole);
   if(await persist(rows)){
    const saved=roundsRef.current.find(row=>row.id===value.id);
    if(!saved)return;
    indexRef.current=startingHole-1;
    setCurrentIndex(startingHole-1);
    setPuttFeetDraft('');
    setActiveRound(saved);
    setSyncStatus(localSaved);
   }
  }catch(e){setError(e instanceof Error?e.message:'Manual round could not be started.');}
  finally{manualStartInProgress.current=false;}
 },[active,busy,currentMember,localCourseCard,localMapCourseId,localMapRoutes,manualCourseName,mappedManualCourseKey,memberId,memberSessionCurrent,persist,requestedLocalStartHole,reviewedHoleImages,visibleLayout,setActiveRound]);
 const requestedLocalStartAttempted=useRef(false);
 useEffect(()=>{
  if(!ready||error||(!requestedLocalHoleCount&&!requestedLocalStartHole)||
   (!localCourseCard&&!requestedLocalStartHole&&!startOnMap)||requestedLocalStartAttempted.current)return;
  // A single-hole action can resume the member's actual round even if the
  // preview displayed a default tee or a full 18-hole card.
  const activeMatches=manualActive&&
    (requestedLocalStartHole!==undefined?requestedLocalStartHole<=fieldRoundHoleCount(manualActive):fieldRoundHoleCount(manualActive)===requestedLocalHoleCount)&&
    (localCourseCard?manualActive.courseId===localCourseCard.courseId&&
      (!requestedLocalTeeConfirmed||manualActive.teeName===localCourseCard.teeName):
      (!requestedLocalTeeConfirmed&&mappedManualCourseKey&&manualActive.courseId===mappedManualCourseKey)||
      (manualActive.teeId==='not-selected'&&manualActive.courseName===manualCourseName.trim()&&
       (manualActive.courseId==='manual-entry'||manualActive.courseId===mappedManualCourseKey)));
  if(activeMatches){
   requestedLocalStartAttempted.current=true;
   const hole=requestedLocalStartHole??fieldRoundCurrentHole(manualActive);
   void selectHole(hole-1,manualActive).then(opened=>{
    if(opened){setActiveRound(roundRef.current??manualActive);setSyncStatus(localSaved);}
   });
   return;
  }
  if(!requestedLocalHoleCount)return;
  // The course screen already received an explicit Start Round, Score Hole or Track Shot action.
  requestedLocalStartAttempted.current=true;
  void startManual(requestedLocalHoleCount,true);
 },[ready,error,requestedLocalHoleCount,requestedLocalStartHole,requestedLocalTeeConfirmed,localCourseCard,manualActive,manualCourseName,mappedManualCourseKey,selectHole,setActiveRound,startManual,startOnMap]);
 const showCompletedRound=useCallback((saved:FieldRound)=>{
  if(onCompletedResume&&!editSavedRound){
   onCompletedResume(saved);
   return;
  }
  void selectHole(0,saved);
  setActiveRound(saved);
 },[onCompletedResume,editSavedRound,selectHole,setActiveRound]);

 const resume=useCallback(async(r:FieldRound)=>{
  if(r.deletion)return setError('This round is deleted locally and cannot be resumed.');
  if(!accountRoundCurrent())return setError('Verify your account to resume.');
  let recovered=r;
  if(!r.publicId&&!r.completedAt){
   const identity={memberId,currentMember,sessionCurrent:()=>roundsLoaded.current&&memberSessionCurrent()};
   // The Watch may have finished the round while this iPhone was asleep.
   // Re-read encrypted storage even when another screen has already merged its scores.
   let restored:FieldRound[];
   try{
    await reconcileManualWatchHistory(encryptedRounds,identity,[r]).catch(()=>null);
    restored=await readMemberPhoneRounds(encryptedRounds,identity);
   }catch(error){
    setError(error instanceof Error?error.message:'The saved round could not be verified.');
    return;
   }
   if(!roundsLoaded.current||!accountRoundCurrent())return;
   const latest=restored.find(value=>value.id===r.id);
   if(!latest||latest.deletion)return setError('This saved round is unavailable to resume.');
   roundsRef.current=restored;
   setRounds(restored);
   recovered=latest;
  }
  if(recovered.completedAt){showCompletedRound(recovered);return true;}

  // Record an explicit Resume before restoring the licensed score journal.
  onResumeRequested?.(r);
  try{recovered=await readJournal(recovered);}catch{
   setError('This round’s saved score journal could not be verified. Your existing local scores were not changed.');
   logSyncFailure('journal-read','invalid-response');
   return;
  }
  if(!roundsLoaded.current)return;
  if(!accountRoundCurrent())return setError('Your account changed. Sign in again to resume this round.');
  if(recovered.completedAt){showCompletedRound(recovered);return true;}

  if(!(await persist(current=>{
   const latest=current.find(value=>value.id===r.id);
   if(!latest||latest.deletion)throw Error('This saved round is unavailable to resume.');
   if(latest.completedAt){recovered=latest;return current;}
   if(!latest.publicId)recovered=latest;
   return activatePhoneRoundAtHole(upsertFieldRound(current,recovered,memberId),recovered.id,fieldRoundCurrentHole(recovered));
  })))return setError('Your round position could not be restored. Existing scores remain unchanged.');
  if(!roundsLoaded.current||!accountRoundCurrent())return;
  recovered=roundsRef.current.find(value=>value.id===r.id)??recovered;
  if(recovered.completedAt){showCompletedRound(recovered);return true;}
  const hole=fieldRoundCurrentHole(recovered);
  indexRef.current=hole-1;
  setCurrentIndex(hole-1);
  setPuttFeetDraft((recovered.holes[hole-1]?.puttFeet??[]).join(', '));
  setActiveRound(recovered);
  setSyncStatus(recovered.sync==='saved'&&!recovered.pendingEvents?.length?accountAcknowledged(recovered.serverRevision??0):recovered.pendingEvents?.length?accountSyncPending:localSaved);
  let syncTarget=recovered;
  if(recovered.publicId&&startRound&&(recovered.sync!=='saved'||!Number.isSafeInteger(recovered.serverRevision))){
   const started=await startRound(recovered,hole);
   if(started.ok){
    const hasPending=!!recovered.pendingEvents?.length;
    const registered={...recovered,serverRevision:started.revision??0,sync:hasPending?'pending' as const:'saved' as const};
    if(await persistAndSet(registered)){
     syncTarget=roundRef.current??registered;
     if(!hasPending)setSyncStatus(accountAcknowledged(registered.serverRevision??0));
    }
   }else{
    setSyncStatus(syncFailureStatus(started.reason));
    logSyncFailure('round-resume',started.reason,started.httpStatus);
   }
  }
  if(!roundsLoaded.current||!accountRoundCurrent())return;
  void syncPending(syncTarget,hole);
  onResumeRound?.();
  onRoundRestored?.(recovered,hole);
  return true;
 },[accountRoundCurrent,currentMember,memberId,memberSessionCurrent,readJournal,showCompletedRound,setActiveRound,startRound,persist,persistAndSet,syncPending,onResumeRequested,onResumeRound,onRoundRestored]);

 useEffect(()=>{
  if(!ready||!initialRoundId||roundRef.current?.id===initialRoundId||initialResumeStarted.current===initialRoundId)return;
  let live=true;
  initialResumeStarted.current=initialRoundId;
  setError('');
  const saved=roundsRef.current.find(value=>value.id===initialRoundId);
  if(!saved||saved.deletion){
   setInitialResumeState('failed');
   setError('This saved round is unavailable to resume. Your saved data was not changed.');
   return;
  }
  if(saved.completedAt){showCompletedRound(saved);return;}
  setInitialResumeState('loading');
  void resume(saved).then(opened=>{
   if(!live)return;
   if(opened)setInitialResumeState('idle');
   else{
    setInitialResumeState('failed');
    setError(value=>value||'The saved round could not be restored. Your existing scores remain unchanged.');
   }
  }).catch(()=>{
   if(!live)return;
   setInitialResumeState('failed');
   setError('The saved round could not be restored. Your existing scores remain unchanged.');
  });
  return()=>{live=false;};
 },[ready,initialRoundId,resume,initialResumeAttempt,showCompletedRound]);
 const manualWatchSaving=useRef(false);
 const [manualWatchStatus,setManualWatchStatus]=useState<{roundId:string;hole:number;message:string}>();
 const manualPhoneDraft=useRef(false);
 const quickScoring=quickRoundScoringEnabled(),quickPhoneDraft=useRef(false),savingQuickHole=useRef(false),finishingRound=useRef(false);
 const markQuickDraft=useCallback((dirty:boolean)=>{quickPhoneDraft.current=dirty;manualPhoneDraft.current=dirty||savingQuickHole.current||finishingRound.current;},[]);
 useEffect(()=>{manualPhoneDraft.current=busy||finishingRound.current||(quickScoring?quickPhoneDraft.current||savingQuickHole.current:!!scoreDraft.scope||!!puttFeetDraft);},[busy,quickScoring,scoreDraft.scope,puttFeetDraft]);
 const readyForWatchScores=ready&&(!initialRoundId||round?.id===initialRoundId);
 const manualWatchRoundId=round&&!round.publicId&&!round.completedAt&&!round.deletion?round.id:null;
 const previewRoundId=round&&!round.publicId&&!round.deletion?round.id:null;
 useEffect(()=>{
  if(!manualWatchRoundId||!shotHistoryAvailable)return;
  const recover=()=>{if(AppState.currentState==='active'&&accountRoundCurrent())void recoverWatchShots({memberScope:memberId,isCurrent:accountRoundCurrent},manualWatchRoundId).catch(()=>{});};
  recover();const subscription=AppState.addEventListener('change',state=>{if(state==='active')recover();});
  return()=>subscription.remove();
 },[manualWatchRoundId,memberId,accountRoundCurrent]);
 const roundHoleFacts=round?.holes[currentIndex];
 const roundHoleNumber=roundHoleFacts?.number;
 const [imageryAttempt,setImageryAttempt]=useState(0);
 const selectedMapScope = !!round && (localCourseCard?.courseId === round.courseId ||
   !localCourseCard && round.teeId==='not-selected' && round.courseName===manualCourseName.trim() &&
    (round.courseId==='manual-entry' || round.courseId===mappedManualCourseKey));
 const savedMaps=useSavedRoundMaps(round,selectedMapScope,imageryAttempt,accountRoundCurrent);
 const roundMapRoutes=(selectedMapScope?localMapRoutes:undefined)??savedMaps.routes??emptyMapRoutes;
 const mappedRoute=roundHoleNumber?pairMapForHole(roundMapRoutes,roundHoleNumber):undefined;
 const directMapCourseId=round&&!golfbertPreviewCourse(round.courseId)
   ?(selectedMapScope?localMapCourseId:undefined)??savedMaps.courseId:undefined;
 const fallbackMapCourseId=mappedRoute?'golfbert-preview-'+mappedRoute.id:directMapCourseId;
 const previewCourseId = fallbackMapCourseId ?? round?.courseId;
 const previewCourseName = mappedRoute?.label??round?.courseName;
 const previewTeeName = round?.teeName;
 const previewHoleNumber = mappedRoute?.hole??roundHoleNumber;
 const roundLayout = (round&&!round.publicId&&(round.courseId===localCourseCard?.courseId||
  round.teeId==='not-selected'&&round.courseId===mappedManualCourseKey) ? visibleLayout : undefined)??savedMaps.layout;
 const hasLayoutHole = roundHoleNumber!==undefined&&roundLayout?.paths.has(roundHoleNumber)===true;
 const hasNationalHole = hasLayoutHole&&!!roundLayout?.nationalPack&&!roundLayout.geometryFallback;
 const waitingForNationalMap=!!round?.localMaps?.nationalCourse&&savedMaps.loading&&!roundLayout?.nationalPack;
 const reviewed = (roundHoleNumber!==undefined&&round?.courseId===localCourseCard?.courseId&&
  round?.teeName===localCourseCard?.teeName ? reviewedHoleImages : undefined)??savedMaps.reviewed;
 const reviewedHoleImage=roundHoleNumber===undefined?undefined:reviewed?.images[roundHoleNumber];
 const usesPublicDirectory=round?.teeId==='opengolfapi'||
  (round?.teeId==='golfcourseapi'||round?.teeId==='not-selected')&&String(round.courseId).startsWith('course:');
 const publicGeometryCourseId=savedMaps.publicCourseId??(round&&!round.publicId&&usesPublicDirectory
  ?openGolfCourseIdFromKey(String(round.courseId)):undefined);
 const {diagrams,loading:diagramLoading,retryable:diagramRetryable}=useOpenGolfHoleDiagrams(
  !hasLayoutHole?publicGeometryCourseId:undefined,
  roundHoleNumber===undefined?[]:[roundHoleNumber],imageryAttempt,areaCourse);
 const localPreviewLayout=roundHoleNumber===undefined?undefined:
  hasLayoutHole?roundLayout:diagrams[roundHoleNumber]??undefined;
 const publicWatchImage=useMemo(()=>manualWatchRoundId&&roundHoleNumber!==undefined
  ?{roundId:manualWatchRoundId,hole:roundHoleNumber,layout:localPreviewLayout,reviewed}
  :undefined,[localPreviewLayout,manualWatchRoundId,reviewed,roundHoleNumber]);
 const [paidHoleMap,setPaidHoleMap]=useState<{
  roundId:string; courseId:string|number; hole:number; teeName:string; attempt:number; data?:Awaited<ReturnType<typeof readGolfbertPreviewHole>>; retryable?:boolean;
 }>();
 useEffect(()=>{
  if(waitingForNationalMap||hasNationalHole||!previewRoundId||previewCourseId===undefined||!previewCourseName||!previewTeeName||!previewHoleNumber||!golfbertPreviewCourse(previewCourseId)||
   currentMember()!==memberId||!memberSessionCurrent())return;
  const controller=new AbortController();
  const update=(data?:Awaited<ReturnType<typeof readGolfbertPreviewHole>>,retryable?:boolean,reused=false)=>{
   if(!controller.signal.aborted&&currentMember()===memberId&&memberSessionCurrent()){
    setPaidHoleMap({roundId:previewRoundId,courseId:previewCourseId,hole:previewHoleNumber,teeName:previewTeeName,attempt:imageryAttempt,data,retryable});
    if(data&&!reused)onHolePreview?.(previewCourseId,previewHoleNumber,data,data.teeName!==undefined);
   }
  };
  const selectedTee=round?.teeId==='not-selected'||mappedRoute?.holeOrder?undefined:golfbertTeeLabel(previewTeeName);
  const recent=readRecentHolePreview?.(previewCourseId,previewHoleNumber,selectedTee);
  if(recent&&(!fallbackMapCourseId||!selectedTee||
    recent.verifiedTeeFacts?.par===roundHoleFacts?.par&&recent.verifiedTeeFacts?.yards===roundHoleFacts?.yards)){
   update(recent,undefined,true);
   return ()=>controller.abort();
  }
  void readGolfbertHoleWithMapFallback(previewCourseId,previewHoleNumber,selectedTee,previewCourseName,controller.signal,fallbackMapCourseId?roundHoleFacts:undefined)
   .then(data=>update(data),error=>{
    const retryable=retryableGolfbertMapError(error);
    const mapOnly=retryable?readRecentHolePreview?.(previewCourseId,previewHoleNumber):undefined;
    update(mapOnly,retryable,!!mapOnly);
   });
  return ()=>controller.abort();
 },[waitingForNationalMap,hasNationalHole,fallbackMapCourseId,previewRoundId,previewCourseId,previewHoleNumber,previewTeeName,previewCourseName,roundHoleFacts,mappedRoute?.holeOrder,round?.teeId,memberId,currentMember,memberSessionCurrent,imageryAttempt,onHolePreview,readRecentHolePreview]);
 const paidPreview=!waitingForNationalMap&&!hasNationalHole&&paidHoleMap?.roundId===previewRoundId&&paidHoleMap?.courseId===previewCourseId&&paidHoleMap?.hole===previewHoleNumber&&paidHoleMap?.teeName===previewTeeName&&paidHoleMap?.attempt===imageryAttempt?paidHoleMap:undefined;
 const manualWatchClear=useRef<ReturnType<typeof setTimeout>|null>(null);
 const publishManualWatch=useRef<(()=>void)|null>(null);
 const watchPreview=useRef({displayHole:roundHoleNumber,preview:paidPreview,supplementary:!!fallbackMapCourseId});
 const watchImage=useRef(publicWatchImage);
 const watchMap=useRef<{roundId:string;hole:number;tee:string;map:ManualWatchMap}|undefined>(undefined);
 const watchTee=round?.teeName;
 const receiveWatchMap=useCallback((map:ManualWatchMap)=>{
  if(!manualWatchRoundId||roundHoleNumber===undefined||!watchTee)return;
  watchMap.current={roundId:manualWatchRoundId,hole:roundHoleNumber,tee:watchTee,map};
  publishManualWatch.current?.();
 },[manualWatchRoundId,roundHoleNumber,watchTee]);
 useEffect(()=>{
  watchPreview.current={displayHole:roundHoleNumber,preview:paidPreview,supplementary:!!fallbackMapCourseId};
  watchImage.current=publicWatchImage;
  publishManualWatch.current?.();
 },[fallbackMapCourseId,paidPreview,publicWatchImage,roundHoleNumber]);
 const manualWatchToken=useRef<{roundId:string;hole:number;token:string}|null>(null);
 const [readyWatchRound,setReadyWatchRound]=useState<string>();
 const offlineDeliveredRound=useRef<string|null>(null);
 const preparedWatchMaps=useRef<{roundId:string;images:Map<number,string>;preparing:boolean}|undefined>(undefined);
 const watchMapCourseId=directMapCourseId??round?.courseId;
 const watchCourseName=round?.courseName;
 const watchHoleCount=round?fieldRoundHoleCount(round):0;
 const nationalPrepared=useMemo(()=>{
  if(!manualWatchRoundId)return undefined;
  const images=prepareNationalWatchImages(roundLayout,watchHoleCount);
  return images?{roundId:manualWatchRoundId,images,preparing:false}:undefined;
 },[manualWatchRoundId,roundLayout,watchHoleCount]);
 useEffect(()=>{
  const current=roundRef.current;
  if(waitingForNationalMap||!manualWatchRoundId||readyWatchRound!==manualWatchRoundId||current?.id!==manualWatchRoundId||
    !watchCourseName||watchMapCourseId===undefined||!accountRoundCurrent())return;
  if(nationalPrepared){preparedWatchMaps.current=nationalPrepared;publishManualWatch.current?.();return;}
  const controller=new AbortController();
  const images=new Map<number,string>();
  const prepared={roundId:manualWatchRoundId,images,preparing:true};
  preparedWatchMaps.current=prepared;
  const holes=current.holes.slice(0,fieldRoundHoleCount(current));
  const publish=(hole:number,image:string)=>{
   if(controller.signal.aborted||!accountRoundCurrent())return;
   images.set(hole,image);
  };
  for(const hole of holes){
   const image=manualWatchLayoutImage(hole.number,roundLayout,reviewed);
   if(image)publish(hole.number,image);
  }
  publishManualWatch.current?.();
  const publicMaps=async()=>{
   if(!publicGeometryCourseId)return;
   const layouts=await readOsmHoleLayouts(publicGeometryCourseId);
   for(const hole of holes){
    if(images.has(hole.number)&&!reviewed?.images[hole.number])continue;
    const layout=layouts.get(hole.number);
    if(!layout)continue;
    const image=manualWatchLayoutImage(hole.number,layout,reviewed);
    if(image)publish(hole.number,image);
   }
  };
  void Promise.allSettled([
   publicMaps(),
   prepareManualWatchGolfbertImages({courseId:watchMapCourseId,courseName:watchCourseName,routes:roundMapRoutes,
    holes,reviewed,signal:controller.signal,onImage:publish}),
  ]).then(()=>{
   if(!controller.signal.aborted&&accountRoundCurrent()){
    prepared.preparing=false;
    publishManualWatch.current?.();
   }
  });
  return ()=>controller.abort();
 },[manualWatchRoundId,readyWatchRound,watchMapCourseId,watchCourseName,roundMapRoutes,roundLayout,reviewed,publicGeometryCourseId,accountRoundCurrent,nationalPrepared,waitingForNationalMap]);

 useEffect(()=>{
  if(!readyForWatchScores||!encryptedRounds?.readManualWatchScorecards)return;
  let live=true,pulling=false;
  const pull=async()=>{
   if(!live||pulling||!roundsLoaded.current||manualWatchSaving.current||manualPhoneDraft.current||
      AppState.currentState!=='active'||!accountRoundCurrent())return;
   pulling=true;
   try{
    const cards=await readPairedManualWatchScorecards(encryptedRounds,memberId,roundsRef.current);
    if(!live||!cards?.length||!accountRoundCurrent()||manualPhoneDraft.current||manualWatchSaving.current||
       AppState.currentState!=='active'||mergeManualWatchScorecards(roundsRef.current,cards)===roundsRef.current)return;
    manualWatchSaving.current=true;
    try{
     if(!(await persist(rows=>mergeManualWatchScorecards(rows,cards)))||!live)return;
     const current=roundRef.current;
     const synced=current&&roundsRef.current.find(row=>row.id===current.id);
     if(current&&synced&&synced!==current){
      if(synced.completedAt&&!current.completedAt&&current.id===initialRoundId&&onCompletedResume&&!editSavedRound){
       showCompletedRound(synced);
       return;
      }
      roundRef.current=synced;
      setRound(synced);
      const nextIndex=fieldRoundCurrentHole(synced)-1;
      indexRef.current=nextIndex;setCurrentIndex(nextIndex);setSyncStatus(localSaved);
     }
    }finally{manualWatchSaving.current=false;}
   }catch{/* Watch scores remain encrypted on the Watch until the next connection. */}
   finally{pulling=false;}
  };
  void pull();
  const timer=setInterval(()=>void pull(),7_000);
  const listener=AppState.addEventListener('change',state=>{if(state==='active')void pull();});
  return()=>{live=false;clearInterval(timer);listener.remove();};
 },[readyForWatchScores,memberId,accountRoundCurrent,persist,initialRoundId,onCompletedResume,editSavedRound,showCompletedRound]);

 useEffect(()=>{
  if(!manualWatchRoundId)return;
  const bridge=NativeModules.SoulWalkWatchConnectivityModule as {
   setManualGolfCard?:(card:Record<string,unknown>)=>Promise<'round-ready'|'received'|'reachable'|'disconnected'>;
   completeManualGolfScore?:(requestId:string,accepted:boolean,roundComplete:boolean)=>void;
  }|undefined;
  if(!bridge?.setManualGolfCard||!bridge.completeManualGolfScore)return;
  if(manualWatchClear.current!==null){
   clearTimeout(manualWatchClear.current);
   manualWatchClear.current=null;
  }
  if(manualWatchToken.current?.roundId!==manualWatchRoundId||manualWatchToken.current.hole!==currentIndex+1)
   manualWatchToken.current={roundId:manualWatchRoundId,hole:currentIndex+1,token:newCourseRequestId()};
  const {token}=manualWatchToken.current;
  let preparedPaidMap:typeof paidPreview;
  let previewPrepared=false;
  let riverbend:string|undefined;
  let initialMap:ManualWatchMap|undefined;
  const publish=()=>{
   const current=roundRef.current,hole=current?.holes[indexRef.current];
   if(!current||!hole||hole.number!==currentIndex+1||current.publicId||current.completedAt||current.deletion||current.id!==manualWatchRoundId||
      AppState.currentState!=='active'||currentMember()!==memberId||!memberSessionCurrent())return;
   const {displayHole,preview:loaded,supplementary}=watchPreview.current;
   const matched=loaded?.roundId===current.id&&displayHole===hole.number&&loaded.teeName===current.teeName?loaded:undefined;
   if (!previewPrepared || preparedPaidMap!==matched) {
    previewPrepared=true;
    preparedPaidMap=matched;
    riverbend=undefined;
    const sandboxAerial=riverbendGolfbertAerial(current.courseId,hole.number);
    const aerial=sandboxAerial??matched?.data;
    initialMap=matched?.data?initialGolfbertWatchMap(matched.data,hole.yards):undefined;
    if (aerial&&hole.yards!==undefined&&(sandboxAerial||matched?.data?.teeName)&&(!supplementary ||
        plausibleMapReference(aerial.tee,aerial.green,hole.yards))) {
     const edge=(points:typeof aerial.polygons[number]['points'])=>nearestMappedEdge(aerial.tee,points)?.yards;
     const green=aerial.polygons.find(polygon=>polygon.key.startsWith('Green'));
     const front=green&&edge(green.points);
     const back=green&&Math.max(...green.points.map(point=>distanceMeters(aerial.tee,point)/.9144));
     const bunkerEdges=aerial.polygons.filter(polygon=>polygon.key.startsWith('Sand')).flatMap(polygon=>{
      const yards=edge(polygon.points);
      return yards===undefined?[]:[yards];
     });
     riverbend=JSON.stringify({
      courseName:golfbertPreviewCourse(current.courseId)||supplementary ? current.courseName.slice(0,60) : undefined,
      teeName:golfbertPreviewCourse(current.courseId) ? current.teeName.slice(0,24) : undefined,
      yards:hole.yards,par:hole.par,tee:aerial.tee,green:aerial.green,approximate:supplementary,
      front:front===undefined?undefined:Math.round(front),
      reference:Math.round(distanceMeters(aerial.tee,aerial.green)/.9144),
      back:back===undefined?undefined:Math.round(back),
      bunker:bunkerEdges.length?Math.round(Math.min(...bunkerEdges)):undefined,
      shapes:aerial.polygons.filter(polygon=>!polygon.key.startsWith('Water')).slice(0,16).map(polygon=>({
       sand:polygon.key.startsWith('Sand'),
       points:polygon.points.filter((_, index)=>index%Math.ceil(polygon.points.length/24)===0),
      })).filter(polygon=>polygon.points.length>=3),
     });
    }
   }
   const image=watchImage.current;
   const fallback=image?.roundId===current.id&&image.hole===hole.number?image:undefined;
   const displayed=watchMap.current;
   const confirmed=displayed?.roundId===current.id&&displayed.hole===hole.number&&displayed.tee===current.teeName?displayed.map:undefined;
   const map=confirmed?.golfbert||confirmed?.yardage||confirmed?.reviewedTarget||confirmed?.greenTargets
    ? {...confirmed,greenTargets:confirmed.greenTargets??initialMap?.greenTargets}:initialMap;
   const prepared=nationalPrepared?.roundId===current.id?nationalPrepared:preparedWatchMaps.current?.roundId===current.id?preparedWatchMaps.current:undefined;
   const holeImage=manualWatchHoleImage(hole.number,fallback?.layout,fallback?.reviewed,Date.now(),map)??prepared?.images.get(hole.number);
   const scorecard=current.holes.slice(0,fieldRoundHoleCount(current)).map(row=>({
    hole:row.number,par:row.par,yards:row.yards,handicap:row.strokeIndex,
    strokes:row.strokes,putts:row.putts,penalties:row.penalties,editedAt:row.editedAt,
    holeImage:row.number===hole.number?holeImage:prepared?.images.get(row.number),
   }));
   void bridge.setManualGolfCard?.({scorecard:JSON.stringify(scorecard),...(shotHistoryAvailable?{shotClubs:trackingClubList}:{}),mapsPreparing:!prepared||prepared.preparing,...(riverbend?{riverbend}:{}),...(holeImage?{holeImage}:{}),
    ...(map?.yardage?{displayYardage:map.yardage}:{}),
    memberScope:memberId,roundId:current.id,token,hole:hole.number,count:fieldRoundHoleCount(current),
    strokes:hole.strokes??0,putts:hole.putts??0,penalties:hole.penalties??0,
    courseName:current.courseName.slice(0,160),
    ...(current.golfCoreSourceURL?{golfCoreSourceURL:current.golfCoreSourceURL}:{}),
    ...(hole.yards!==undefined?{teeName:current.teeName.slice(0,80),yards:hole.yards}:{}),
    ...(hole.par!==null?{par:hole.par}:{})}).then(delivery=>{
    if(manualWatchToken.current?.token!==token)return;
    if(delivery==='round-ready'){offlineDeliveredRound.current=manualWatchRoundId;setReadyWatchRound(manualWatchRoundId);}
    const mapCount=scorecard.filter(row=>!!row.holeImage).length;
    const message=delivery==='round-ready'
     ? prepared?.preparing || !prepared ? 'Watch scoring ready · preparing hole maps'
       : `Watch ready · ${scorecard.length} holes · ${mapCount} maps`
     : delivery==='received'?'Round received on Apple Watch':delivery==='reachable'?'Apple Watch reachable · waiting for the round':'Open SoulGolf on your Apple Watch to connect.';
    setManualWatchStatus({roundId:manualWatchRoundId,hole:currentIndex+1,message});
   }).catch(()=>{
    if(manualWatchToken.current?.token===token)setManualWatchStatus({roundId:manualWatchRoundId,hole:currentIndex+1,message:'This round could not be sent to Apple Watch.'});
   });
  };
  const emitter=new NativeEventEmitter(NativeModules.SoulWalkWatchConnectivityModule);
  const subscription=emitter.addListener('onSoulGolfManualWatchScore',async raw=>{
   const event=raw as {requestId:string;token:string;memberScope:string;hole:number;strokes:number;putts:number;penalties:number};
   const complete=(accepted:boolean,roundComplete=false)=>bridge.completeManualGolfScore?.(event.requestId,accepted,roundComplete);
   const current=roundRef.current,index=indexRef.current,hole=current?.holes[index];
   if(manualWatchSaving.current||manualPhoneDraft.current||manualWatchToken.current?.token!==token||event.token!==token||event.memberScope!==memberId||
      !current||!hole||event.hole!==hole.number||current.id!==manualWatchRoundId||current.publicId||current.completedAt||current.deletion||
      AppState.currentState!=='active'||currentMember()!==memberId||!memberSessionCurrent()){complete(false);return;}
   manualWatchSaving.current=true;
   try{
    const saved=applyManualWatchScore(current,event);
    if(!saved||!(await persistAndSet(saved))){complete(false);return;}
    const nextIndex=fieldRoundCurrentHole(saved)-1;
    indexRef.current=nextIndex;setCurrentIndex(nextIndex);setSyncStatus(localSaved);
    complete(true,!!saved.completedAt);
    if(saved.completedAt)setShowRoundScore(true);
    else if(index===nextIndex)publish();
   }catch{complete(false);}
   finally{manualWatchSaving.current=false;}
  });
  publishManualWatch.current=publish;
  publish();
  const timer=setInterval(publish,7_000);
  const visibility=AppState.addEventListener('change',state=>{
   if(state==='active')publish();
  });
  return()=>{
   clearInterval(timer);visibility.remove();subscription.remove();publishManualWatch.current=null;
   // A new hole replaces the previous card immediately. Allow its effect to
   // publish before clearing the card when leaving the round altogether.
   manualWatchClear.current=setTimeout(()=>{
    manualWatchClear.current=null;
    const ended=roundRef.current?.id===manualWatchRoundId&&
     (roundRef.current.completedAt||roundRef.current.deletion);
    if(!ended&&AppState.currentState!=='active'&&currentMember()===memberId)return;
    if(!ended&&offlineDeliveredRound.current===manualWatchRoundId&&accountRoundCurrent())return;
    void bridge.setManualGolfCard?.({clear:true,token}).catch(()=>{});
   },250);
  };
 },[manualWatchRoundId,currentIndex,memberId,currentMember,memberSessionCurrent,persistAndSet,accountRoundCurrent,nationalPrepared,trackingClubList]);
 const saveAndNext=async()=>{if(manualWatchSaving.current)return;let current=roundRef.current;if(!current)return;if(current.deletion){setError('This round is deleted locally and cannot be edited.');return;}const holeCount=fieldRoundHoleCount(current),orderedPuttFeet=parsePuttFeet(puttFeetDraft);if(orderedPuttFeet===null){setError('Enter up to 10 putt distances in order, separated by commas.');return;}const input=scoreDraft.scope===`${current.id}:${current.holes[indexRef.current]?.number}`?scoreDraft:{scope:`${current.id}:${current.holes[indexRef.current]?.number}`,strokes:current.holes[indexRef.current]?.strokes===null?'':String(current.holes[indexRef.current]?.strokes),putts:current.holes[indexRef.current]?.putts===null?'':String(current.holes[indexRef.current]?.putts),penalties:String(current.holes[indexRef.current]?.penalties??0),bunkerShots:String(current.holes[indexRef.current]?.bunkerShots??0)},parsed=parseHoleScoreDraft(input);if(!parsed.ok){setError(parsed.field==='strokes'?'Enter strokes from 1 to 30.':parsed.field==='putts'?'Enter putts from 0 to 10, no greater than strokes.':parsed.field==='penalties'?'Enter penalty strokes from 0 to 10.':'Enter sand shots from 0 to 10.');return;}const activeHole=current.holes[indexRef.current],nextHole=activeHole.number===holeCount?1:activeHole.number+1;try{current=replaceFieldHole(current,indexRef.current,{strokes:parsed.strokes,putts:parsed.putts,penalties:parsed.penalties,bunkerShots:parsed.bunkerShots,...(JSON.stringify(activeHole.puttFeet??[])!==JSON.stringify(orderedPuttFeet)?{puttFeet:orderedPuttFeet}:{})});if(current.completedAt){
  if(await persistAndSet(current))setSyncStatus(localSaved);
  return;
 }current={...current,isActive:true,currentHole:nextHole,updatedAt:nowISO()};if(!current.publicId){const saved=await saveManualHoleBeforeAdvance(current,indexRef.current,orderedPuttFeet,persistAndSet);if(saved.completed){const finished=await recordEndEvent(saved.round);void syncPending(finished,holeCount);return;}if(!(await selectHole(saved.nextIndex,saved.round)))return;
  setActiveRound(roundRef.current??saved.round);
  setScoreDraft({scope:'',strokes:'',putts:'',penalties:'',bunkerShots:''});
  setSyncStatus(localSaved);
  Keyboard.dismiss();
  if(onSavedHoleAdvance)onSavedHoleAdvance(saved.nextIndex+1);
  else setShowRoundScore(false);
  return;
 }let next=await recordScoreEvent(current,indexRef.current+1);if(fieldRoundIsFullyScored(next)){setActiveRound(next);setScoreDraft({scope:'',strokes:'',putts:'',penalties:'',bunkerShots:''});void syncPending(next,holeCount);return;}const nextIndex=nextHole-1;if(!(await selectHole(nextIndex,next)))return;next=roundRef.current??next;setActiveRound(next);setScoreDraft({scope:'',strokes:'',putts:'',penalties:'',bunkerShots:''});void syncPending(next,nextHole);}catch(e){setError(e instanceof Error?e.message:'Score could not be saved. The hole did not advance; keep the screen open and retry.');}};
 const finish=async()=>{
  if(finishingRound.current||manualWatchSaving.current)return;
  const current=roundRef.current;
  if(!current)return;
  const holeCount=fieldRoundHoleCount(current);
  if(!fieldRoundIsFullyScored(current)){
   setError(`Enter strokes for all ${holeCount} holes before completing the round.`);
   return;
  }
  if(current.completedAt){setActiveRound(current);return;}
  finishingRound.current=true;
  manualPhoneDraft.current=true;
  try{
   let next=current;
   if(current.publicId){
    for(const savedHole of next.holes.slice(0,holeCount))next=await recordScoreEvent(next,savedHole.number);
    next=roundRef.current?.id===next.id?roundRef.current:next;
   }
   next=await recordEndEvent(next);
   setError('');
   void syncPending(next,holeCount);
  }catch(e){setError(e instanceof Error?e.message:'Round completion could not be saved.');}
  finally{
   finishingRound.current=false;
   manualPhoneDraft.current=quickScoring?quickPhoneDraft.current:!!scoreDraft.scope||!!puttFeetDraft;
  }
 };
 const completedRoundEditor=editSavedRound&&!!round?.completedAt;
 const activeRoundId=round?.id;useEffect(()=>{if(!activeRoundId||completedRoundEditor||!encryptedRounds?.readPhoneRoundEvents)return;let live=true;const ingest=async()=>{try{const latest=roundRef.current;if(!latest||latest.id!==activeRoundId||currentMember()!==memberId||!memberSessionCurrent())return;const merged=await readJournal(latest);if(!live)return;let syncValue=merged;if(JSON.stringify(merged.pendingEvents)!==JSON.stringify(latest.pendingEvents)){if(await persistAndSet(merged)){setSyncStatus(accountSyncPending);syncValue=merged;}}void syncPending(syncValue);}catch{if(live)setSyncStatus(localSaved);}};const module=NativeModules.SoulWalkWatchConnectivityModule,emitter=new NativeEventEmitter(module),sub=emitter.addListener('onSoulGolfRoundEvent',(event:{roundId?:string})=>{if(event?.roundId===activeRoundId)void ingest();});const app=AppState.addEventListener('change',state=>{if(state==='active')void ingest();});void ingest();return()=>{live=false;sub.remove();app.remove();};},[activeRoundId,completedRoundEditor,memberId,currentMember,memberSessionCurrent,readJournal,persistAndSet,syncPending]);
 const flyoverVisits=useMemo(()=>createFlyoverVisits(),[]);
 const [showRoundScore, setShowRoundScore] = useState(requestedLocalStartHole!==undefined);
 const [quickCardHole,setQuickCardHole]=useState<number|null>(null),[quickEditHole,setQuickEditHole]=useState<number|null>(null);
 const reviewQuickCard=(number:number)=>{setQuickEditHole(null);setQuickCardHole(number);setShowRoundScore(true);};
 const saveQuickHole=async(number:number,patch:QuickScorePatch)=>{
  if(savingQuickHole.current||manualWatchSaving.current){setError('Your scores are syncing. Try saving again in a moment.');return false;}
  const current=roundRef.current;
  if(!current||current.deletion||currentMember()!==memberId||!memberSessionCurrent()){setError('This round cannot be edited until your account and scorecard are available.');return false;}
  savingQuickHole.current=true;
  try{
   const updated=replaceFieldHole(current,number-1,patch);
   let saved:FieldRound;
   if(updated.publicId&&!updated.completedAt)saved=await recordScoreEvent(updated,number);
   else{
    if(!(await persistAndSet(updated)))return false;
    saved=roundRef.current??updated;
    setSyncStatus(localSaved);
   }
   // Commit the selected score before moving the live round. Editing an earlier
   // hole from the scorecard leaves the current playing hole and Watch in place.
   if(!saved.completedAt&&number===fieldRoundCurrentHole(saved)&&!fieldRoundIsFullyScored(saved)){
    const nextHole=fieldRoundNextHole(saved,number);
    if(await selectHole(nextHole-1,saved))saved=roundRef.current??saved;
   }
   if(saved.publicId&&!saved.completedAt)void syncPending(saved,fieldRoundCurrentHole(saved));
   reviewQuickCard(number);
   Keyboard.dismiss();
   return true;
  }catch(cause){setError(cause instanceof Error?cause.message:'Score could not be verified in encrypted storage. Please retry.');return false;}
  finally{savingQuickHole.current=false;}
 };
 const [keepRoundAwake, setKeepRoundAwake] = useState(false);
 const hasSelectedCourse=!!round&&!round.publicId&&round.courseId===localCourseCard?.courseId;
 const canShowHoleMap = !!hole && (hasSelectedCourse || !!publicGeometryCourseId || hole.yards !== undefined ||
  !!fallbackMapCourseId || hasLayoutHole || !!reviewedHoleImage || savedMaps.loading || !!savedMaps.retryable);
 const hasReviewedAerial = !!round && !round.publicId && !!hole && hole.yards !== undefined &&
  !!reviewedRoundAerial(round.courseId,hole.number);
 const mappedRound = !!round && (round.courseId === riverbendGolfbertCourseId ||
  !!golfbertPreviewCourse(round.courseId) || !!fallbackMapCourseId || hasLayoutHole || hasReviewedAerial ||
  !!reviewedHoleImage || !!publicGeometryCourseId || hasSelectedCourse || savedMaps.loading || !!savedMaps.retryable);
 const mapFocused = ready && mappedRound && !showRoundScore && canShowHoleMap && (!quickScoring||!round?.completedAt);
 const awakeBridge = NativeModules.SoulGolfTransientModule as {
  setKeepScreenAwake?: (config:{enabled:boolean})=>Promise<boolean>;
 } | undefined;
 const keepScreenOn = ready && mappedRound && keepRoundAwake &&
  !!round && !round.completedAt && !round.deletion;
 useEffect(()=>{
  if(!keepScreenOn||!awakeBridge?.setKeepScreenAwake)return;
  const apply=()=>{void awakeBridge.setKeepScreenAwake?.({
   enabled:AppState.currentState==='active'&&currentMember()===memberId&&memberSessionCurrent(),
  }).catch(()=>{});};
  apply();
  const subscription=AppState.addEventListener('change',apply);
  return()=>{subscription.remove();void awakeBridge.setKeepScreenAwake?.({enabled:false}).catch(()=>{});};
 },[awakeBridge,keepScreenOn,currentMember,memberId,memberSessionCurrent]);
 useEffect(()=>{
  onMapFocus?.(mapFocused);
  return ()=>onMapFocus?.(false);
 },[mapFocused,onMapFocus]);
 const exitRow=inlineBackLabel&&<Pressable accessibilityRole="button" accessibilityLabel={inlineBackLabel}
  onPress={onExit} style={{minHeight:44,justifyContent:'center',paddingHorizontal:spacing.md}}>
  <Text style={{...typography.action,color:colors.teal}}>‹ Back</Text>
 </Pressable>;
 if(!ready)return <>{exitRow}<Text style={{padding:16,color:colors.muted}}>Verifying your scorecards…</Text></>;
 if(!roundsLoaded.current)return <View style={{padding:spacing.md,gap:spacing.sm}}>
  {exitRow}
  <Text accessibilityRole="alert" style={{color:colors.error}}>{error||'Your saved scorecards could not be opened.'}</Text>
  <Action title="Retry Reading Scorecards" onPress={()=>{setError('');setReady(false);setReadAttempt(value=>value+1);}}/>
 </View>;
 if(initialRoundId&&round?.id!==initialRoundId){return <View style={{flex:1,padding:spacing.md,justifyContent:'center',gap:10}}><Text style={{...typography.title,color:colors.forest}}>{initialResumeState==='failed'?'Round not restored':'Resuming your saved round'}</Text><Text accessibilityLiveRegion="polite" accessibilityRole={initialResumeState==='failed'?'alert':'text'} style={{color:initialResumeState==='failed'?colors.error:colors.muted}}>{initialResumeState==='failed'?(error||'Your existing scores are unchanged. Return to Rounds or try again.'): 'Restoring the saved course, tee, hole and scores…'}</Text>{initialResumeState==='failed'?<><Action title="Try Resume Again" onPress={()=>{initialResumeStarted.current=null;setInitialResumeState('loading');setError('');setInitialResumeAttempt(value=>value+1);}}/><Action title="Back to Rounds" onPress={onExit}/></>:<Action title="Back to Rounds" onPress={onExit}/>}</View>;}
 const canTrack=shotHistoryAvailable&&!!round&&!round.completedAt&&!round.deletion&&accountRoundCurrent();
 const shotModal=canTrack&&round&&shotTarget?.roundId===round.id&&shotCurrent()?
  <ShotTracker round={round} hole={shotTarget.hole} readFix={readFix} bag={trackingClubs} memberScope={memberId} isCurrent={shotCurrent} onClose={()=>{setShotTarget(null);if(requestedLocalAction==='shot')onExit();}}/>:null;
 const holeMap = round && !round.publicId && hole && canShowHoleMap
  ? <ScorecardHoleAerial paidPreview={paidPreview} courseName={round.courseName} readFix={readFix} pauseLiveGPS={!!shotModal} courseId={previewCourseId??round.courseId} displayHole={mappedRoute?hole.number:undefined} mapOnly={!!fallbackMapCourseId || (hasLayoutHole && hole.yards === undefined)} hole={mappedRoute?.hole??hole.number} publicGeometryHole={hole.number}
      par={hole.par} yards={hole.yards??0} strokeIndex={hole.strokeIndex} teeName={round.teeName}
      fitAvailableHeight={mappedRound} holeLayout={localPreviewLayout} reviewedImage={reviewedHoleImage}
      publicGeometryCourseId={publicGeometryCourseId} publicGeometryManaged flyoverKey={JSON.stringify([memberId,round.id,hole.number])} flyoverVisits={flyoverVisits}
      reviewedTrack={reviewed?.tracks?.[hole.number]} lookingUpImagery={diagramLoading||savedMaps.loading} imageryRetryable={diagramRetryable||savedMaps.retryable}
      reviewedAttribution={reviewed?.attribution} onWatchMap={manualWatchRoundId?receiveWatchMap:undefined}
      golfCoreSourceURL={round.golfCoreSourceURL}
      scorecardAttribution={round.teeId==='opengolfapi'?openGolfAttribution:round.teeId==='club-scorecard'?clubScorecardAttribution:golfbertPreviewCourse(round.courseId)?'Golfbert':undefined} onRetryImagery={()=>setImageryAttempt(value=>value+1)} holeActions={mappedRound ? [
        {label:'Previous hole', glyph:'‹', disabled:index===0||busy, onPress:()=>void selectHole(index-1)},
        {label:'Score', glyph:'Score', onPress:()=>setShowRoundScore(true)},
        ...(canTrack?[{label:'Track shot',glyph:'Shot',onPress:openShotTracking}]:[]),
        {label:'Next hole', glyph:'›', disabled:index+1>=fieldRoundHoleCount(round)||busy, onPress:()=>void selectHole(index+1)},
        ...(awakeBridge?.setKeepScreenAwake&&!round.completedAt&&!round.deletion ? [{
          label:keepRoundAwake?'Allow iPhone auto-lock':'Keep iPhone screen awake',
          glyph:keepRoundAwake?'Awake':'Lock',selected:keepRoundAwake,
          onPress:()=>setKeepRoundAwake(value=>!value),
        }] : []),
      ] : undefined}/>
  : null;
 const watchConnection=manualWatchStatus?.roundId===manualWatchRoundId&&manualWatchStatus?.hole===currentIndex+1?manualWatchStatus.message:undefined;
 if (mappedRound && !showRoundScore && holeMap && (!quickScoring||!round?.completedAt)) return (
  <View style={{flex:1,minHeight:0,padding:spacing.sm,gap:spacing.xs}}>
   {exitRow}
   {watchConnection&&<Text maxFontSizeMultiplier={1.3} style={{fontSize:12,lineHeight:16,color:colors.muted}}>{watchConnection}</Text>}
   <View style={{flex:1,minHeight:0}}>{holeMap}</View>
   {shotModal}
   {error&&<Text accessibilityRole="alert" style={{color:colors.error}}>{error}</Text>}
  </View>
 );
 if(quickScoring&&round&&hole){
  const scoreHole=round.holes[(quickEditHole??hole.number)-1]??hole;
  const reviewing=quickCardHole!==null||(!!round.completedAt&&!editSavedRound&&quickEditHole===null);
  if(reviewing)return <QuickRoundScorecard round={round} highlight={quickCardHole??hole.number} busy={busy} status={watchConnection?[scoreSaveStatus,watchConnection].filter(Boolean).join(' · '):scoreSaveStatus} error={error}
   onSelectHole={number=>{setQuickCardHole(null);setQuickEditHole(number);setError('');}}
   onBack={()=>{setQuickEditHole(quickCardHole??hole.number);setQuickCardHole(null);setError('');}}
   onPlay={()=>{setQuickCardHole(null);setQuickEditHole(null);if(onSavedHoleAdvance)onSavedHoleAdvance(fieldRoundCurrentHole(round));else if(mappedRound&&holeMap)setShowRoundScore(false);}}
   onFinish={()=>void finish()} onExit={onExit}/>;
  return <><QuickHoleEntry key={`${round.id}:${scoreHole.number}:${scoreHole.editedAt??0}`} round={round} hole={scoreHole} busy={busy} status={watchConnection?[scoreSaveStatus,watchConnection].filter(Boolean).join(' · '):scoreSaveStatus} error={error} onDirtyChange={markQuickDraft}
   onSave={patch=>saveQuickHole(scoreHole.number,patch)}
   onBack={()=>{setError('');if(quickEditHole!==null)reviewQuickCard(scoreHole.number);else if(mappedRound&&holeMap)setShowRoundScore(false);else onExit();}}
   onTrackShot={canTrack&&scoreHole.number===round.holes[index]?.number?openShotTracking:undefined}
   onViewCard={()=>reviewQuickCard(scoreHole.number)}/>{shotModal}</>;
 }
 return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:spacing.md,gap:10}}>{exitRow}{mappedRound ? <Action title={`‹ Map · Hole ${index+1}`} onPress={()=>setShowRoundScore(false)}/> : <Text style={{...typography.title,color:colors.ink}}>Phone Scorecard</Text>}<Text accessibilityLiveRegion="polite" style={{...typography.caption,color:scoreSaveStatus.startsWith('Account sync acknowledged')?colors.forest:colors.muted}}>{busy?'Saving securely…':round?scoreSaveStatus:''}</Text>{watchConnection&&<Text style={{...typography.caption,color:colors.muted}}>{watchConnection}</Text>}{error?<Text accessibilityRole="alert" style={{color:colors.error}}>{error}</Text>:null}
 {!round?<>
 {localCourseCard? <>
  <Text style={{...typography.section,color:colors.ink}}>{localCourseCard.courseName} · {localCourseCard.teeName}</Text>
  <Text style={{color:colors.muted}}>Published tee yardage · {(localCourseCard.courseId===riverbendGolfbertCourseId||golfbertPreviewCourse(localCourseCard.courseId))?'Golfbert':(localCourseCard.provider==='ClubScorecard'?clubScorecardAttribution:localCourseCard.provider??'GolfCourseAPI')}. Scores are saved on this {scoreStorageDevice}.</Text>
  <GolfCoreSourceLink sourceURL={localCourseCard.golfCoreSourceURL}/>
  {manualActive?.courseId===localCourseCard.courseId&&manualActive.teeName===localCourseCard.teeName?
   <Action title="Resume Round" disabled={busy} onPress={()=>void resume(manualActive)}/>:null}
  {(!requestedLocalHoleCount||error)&&<Action title="Start Round" disabled={busy}
    onPress={()=>void startManual(localCourseCard.holes.length===18?18:9,!!requestedLocalHoleCount)}/>}
 </>:<> {manualActive?<Action title="Resume Unfinished Round" onPress={()=>void resume(manualActive)}/>:teeOptions.length? <>{[...new Map(teeOptions.map(option=>[option.courseId,{id:option.courseId,name:option.courseName}])).values()].map(course=><View key={String(course.id)} style={{paddingVertical:8}}><Text style={{...typography.section,color:colors.ink}}>{course.name}</Text>{teeOptions.filter(option=>option.courseId===course.id).map(tee=><View key={String(tee.teeId)}><Action title={`Start 9 holes · Front 9 · ${tee.teeName}`} onPress={()=>void start(tee,9)}/><Action title={`Start 18 holes · ${tee.teeName}`} onPress={()=>void start(tee,18)}/></View>)}</View>)}</>:<Text style={{color:colors.muted}}>No verified course card is available. You can still start a manual round below; no par or yardage will be inferred.</Text>}
 <Text style={{...typography.section,color:colors.ink}}>Manual round</Text>
 <Text style={{color:colors.muted}}>Par and yardages stay blank. Scores are encrypted on this device under your account.{scoreStorageDevice==='iPhone'?' Manual rounds are saved locally.':''}</Text>
 <TextInput accessibilityLabel="Course name (optional)" placeholder="Course name (optional)" value={manualCourseName}
  onChangeText={setManualCourseName} maxLength={160} autoCapitalize="words"
  style={{minHeight:46,borderWidth:1,borderColor:colors.controlBorder,borderRadius:10,paddingHorizontal:10,color:colors.ink,backgroundColor:colors.onDark}}/>
 <Action title="Start Manual 9-Hole Round" disabled={busy} onPress={()=>void startManual(9)}/>
 <Action title="Start Manual 18-Hole Round" disabled={busy} onPress={()=>void startManual(18)}/>
 </>}
 {!manualOnly&&<> <Text style={{...typography.section,color:colors.ink}}>Round history</Text>{cloudHistory?.memberId===memberId?<><Text accessibilityLiveRegion="polite" style={{color:colors.forest}}>{cloudHistory.value.statistics.completedRounds} synced rounds · {cloudHistory.value.statistics.totalStrokes} strokes · {cloudHistory.value.statistics.totalPutts} putts · {cloudHistory.value.statistics.totalPenalties} penalties</Text>{visibleCloudHistory.map(item=><Text key={item.round.roundId} style={{paddingVertical:6,color:colors.ink}}>Course {item.round.selection.publicId} · {item.round.selection.courseId} · {item.round.status==='completed'?'Complete':`In progress · Hole ${item.round.currentHole}`} · {item.statistics.totalStrokes} strokes · {item.statistics.totalPutts} putts</Text>)}</>:<Text style={{color:colors.muted}}>Account-synced history is unavailable until a verified server read succeeds.</Text>}{history.completed.length?<><Text style={{...typography.caption,color:colors.muted}}>Saved on this device</Text>{history.completed.map(r=><Text key={r.id} style={{paddingVertical:6,color:colors.ink}}>{r.courseName} · {r.teeName} · {fieldRoundTotals(r).strokes} strokes · {completedDate(r.completedAt!)}</Text>)}</>:null}<Action title="Back" onPress={onExit}/></>}
 </>:<>
  {!mappedRound&&<><Text style={{...typography.section,color:colors.ink}}>{round.courseName} · {round.teeName}</Text>{!round.publicId&&hole?.yards===undefined?<Text style={{color:colors.muted}}>{round.teeId==='opengolfapi'?'Hole yardage unavailable. Use the listed par to score.':'Manual entry · no verified course, tee, par or yardage. Keep this scorecard open to save from your paired Watch.'}</Text>:null}<Text style={{color:colors.ink}}>Hole {index+1} of {fieldRoundHoleCount(round)} · {hole?.par?`Par ${hole.par}`:'Par unavailable'}{hole?.yards!==undefined?` · ${hole.yards} yd from tee`:''} · {totals?.strokes} strokes{totals?.relativeToPar===null?'':` · ${totals!.relativeToPar!>0?'+':''}${totals!.relativeToPar} to par`}</Text></>}
 {!mappedRound&&holeMap}
 {canTrack&&<Action title="Track shot" onPress={openShotTracking}/>}
 {shotModal}
 <GolfCoreSourceLink sourceURL={round.golfCoreSourceURL}/>
 {round.teeId==='opengolfapi'&&<Text style={{...typography.caption,color:colors.muted}}>{openGolfAttribution}</Text>}
 {hole?<><View style={{flexDirection:'row',flexWrap:'wrap'}}><Field label="Strokes" value={scoreInputs.strokes} onChange={v=>setScoreDraft({...scoreInputs,strokes:sanitizeScoreDraft(v)})}/><Field label="Putts" value={scoreInputs.putts} onChange={v=>setScoreDraft({...scoreInputs,putts:sanitizeScoreDraft(v)})}/></View><View style={{flex:1,minWidth:90,margin:4}}><Text style={{...typography.caption,color:colors.muted}}>Ordered putt distances (ft)</Text><TextInput accessibilityLabel="Ordered putt distances in feet" keyboardType="default" value={puttFeetDraft} placeholder="Example: 12, 3.5" onChangeText={setPuttFeetDraft} style={{minHeight:46,borderWidth:1,borderColor:colors.controlBorder,borderRadius:10,paddingHorizontal:10,color:colors.ink,backgroundColor:colors.onDark}}/></View><Field label="Tee club" keyboardType="default" value={hole.teeClubId} onChange={v=>update({teeClubId:v})}/><Text style={{color:colors.ink}}>Fairway</Text><ButtonGroup values={['Hit','Left','Right','N/A']} selected={{hit:'Hit',left:'Left',right:'Right',na:'N/A'}[hole.fairway]} onSelect={v=>update({fairway:({Hit:'hit',Left:'left',Right:'right','N/A':'na'} as const)[v]})}/><View style={{flexDirection:'row',flexWrap:'wrap'}}><Field label="Penalty strokes" value={scoreInputs.penalties} onChange={v=>setScoreDraft({...scoreInputs,penalties:sanitizeScoreDraft(v)})}/><Field label="Sand shots" value={scoreInputs.bunkerShots} onChange={v=>setScoreDraft({...scoreInputs,bunkerShots:sanitizeScoreDraft(v)})}/></View>{isGreenInRegulation(hole)?<Text style={{color:colors.forest}}>Green in regulation</Text>:hole.strokes!==null&&hole.putts!==null&&hole.par!==null?<Text style={{color:colors.muted}}>Not a green in regulation</Text>:<Text style={{color:colors.muted}}>{hole.par===null?'GIR not calculated because par is unverified. You can still save the score.':hole.strokes===null||hole.putts===null?'GIR unavailable until strokes and putts are entered.':'Not a green in regulation'}</Text>}</>:null}
 <View style={{flexDirection:'row',gap:8}}><View style={{flex:1}}><Action title="Previous Hole" disabled={index===0} onPress={()=>selectHole(index-1)}/></View><View style={{flex:1}}><Action title={round.completedAt?'Save Changes':'Save & Next Hole'} disabled={busy} onPress={()=>void saveAndNext()}/></View></View>
 <Text style={{...typography.section,color:colors.ink}}>Jump to hole</Text><ButtonGroup values={round.holes.slice(0,fieldRoundHoleCount(round)).map(h=>String(h.number))} selected={String(index+1)} onSelect={v=>selectHole(Number(v)-1)}/>
 {!round.completedAt?<Action title={`Complete ${fieldRoundHoleCount(round)}-Hole Round`} disabled={busy} onPress={()=>void finish()}/>:<Text style={{color:colors.forest}}>Round complete. {editSavedRound&&round.publicId?`Score changes are saved on this ${scoreStorageDevice}.`:''}</Text>}{!manualOnly&&<Action title="Close · Keep Round" onPress={()=>{setActiveRound(round);onExit();}}/>}
 </>}
 </ScrollView>;
}
