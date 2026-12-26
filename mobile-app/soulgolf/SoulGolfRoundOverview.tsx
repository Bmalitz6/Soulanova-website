import React,{useCallback,useEffect,useMemo,useState} from 'react';
import {GolfCoreSourceLink} from './GolfCoreSourceLink';
import {Alert,AppState,Pressable,ScrollView,StyleSheet,Text,useWindowDimensions,View} from 'react-native';
import type {DeliveredGroup} from './realCourseOutline';
import type {FieldRoundTeeOption} from './memberCourses/flow';
import type {GolfFixReader} from './satellite/useHoleGPS';
import {PhoneFieldScoring} from './PhoneFieldScoring';
import type {Club} from './canonical/src/domain/types';
import {ClubShotStats} from './ShotTracker';
import {recoverWatchShots,shotHistoryAvailable,useShotHistory} from './shotHistory';
import {RoundScoreGrid,quickRoundScoringEnabled} from './QuickRoundScoring';
import {upsertFieldRound,type FieldHole,type FieldRound} from './fieldRound';
import type {CloudRoundHistory,RoundSyncResult} from './roundSync';
import {readMemberPhoneRounds,phoneRoundPersistenceLabel,reconcileManualWatchHistory} from './phoneRoundStorage';
import {devicePhoneRoundStorage as phoneRoundsStorage,scoreStorageDevice} from './phoneRoundNativeStorage';
import {useManualRoundAccountSync} from './useManualRoundAccountSync';
import {markMemberRoundDeleted,roundDeletionConfirmation,visibleMemberRounds} from './roundDeletion';
import {roundHistoryStatistics,roundReadbackMismatch,roundReadbackState,roundScorecardFacts,type RoundFilter} from './roundHistoryModel';
import {colors,minimumTouch,radii,spacing,typography} from '../design/tokens';


const dateLabel=(value:string)=>{const time=Date.parse(value);return Number.isFinite(time)?new Date(time).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'}):'Date unavailable';};
const relative=(value:number|null)=>value===null?'—':value===0?'Even':`${value>0?'+':''}${value}`;
const readbackDetail=(round:FieldRound,remote:CloudRoundHistory['rounds'][number]|undefined)=>{const mismatch=roundReadbackMismatch(round,remote);if(!remote)return 'Account copy not confirmed yet';if(!mismatch)return 'Account copy verified';if(mismatch==='score-count')return `Your account has ${remote.scores.length} scores; ${round.holes.slice(0,round.holesToPlay??18).filter(hole=>hole.strokes!==null).length} remain saved on this ${scoreStorageDevice}.`;const labels:Record<string,string>={'round-identity':'round identity','selection':'course or tee','revision':'round version','status':'round status','score-count':'score count','score-facts':'saved scores'};return `Your account copy differs in ${labels[mismatch]??'round details'}; this ${scoreStorageDevice}’s saved round is preserved.`;};
function PremiumCard({children,style}:React.PropsWithChildren<{style?:object}>){return <View style={[{backgroundColor:colors.surface,borderColor:'#D5C6A4',borderWidth:1,borderRadius:radii.card,padding:spacing.md,gap:8,shadowColor:'#18372F',shadowOpacity:.08,shadowRadius:8,elevation:2},style]}>{children}</View>;}
function Eyebrow({children}:{children:string}){return <Text style={{...typography.eyebrow,color:colors.gold}}>{children.toUpperCase()}</Text>;}
function SmallAction({title,onPress,quiet=false}:{title:string;onPress:()=>void;quiet?:boolean}){return <Pressable accessibilityRole="button" onPress={onPress} style={{minHeight:minimumTouch,justifyContent:'center',alignItems:'center',paddingHorizontal:13,borderRadius:radii.control,backgroundColor:quiet?colors.mist:colors.forest,borderWidth:quiet?0:1,borderColor:colors.gold}}><Text style={{...typography.action,color:quiet?colors.forest:colors.onDark,textAlign:'center'}}>{title}</Text></Pressable>;}
function DestructiveAction({title,onPress}:{title:string;onPress:()=>void}){return <Pressable accessibilityRole="button" onPress={onPress} style={{minHeight:minimumTouch,justifyContent:'center',alignItems:'center',paddingHorizontal:13,borderRadius:radii.control,backgroundColor:'#FCEDEA',borderWidth:1,borderColor:'#B84235'}}><Text style={{...typography.action,color:'#8E2F27',textAlign:'center'}}>{title}</Text></Pressable>;}
function Metric({label,value,detail}:{label:string;value:string;detail?:string}){return <View style={{flexBasis:'47%',flexGrow:1,minHeight:78,padding:11,borderRadius:14,backgroundColor:'#F6F4EC',borderWidth:1,borderColor:'#E7DFC9',gap:4}}><Text style={{...typography.caption,color:colors.muted}}>{label}</Text><Text style={{fontSize:22,fontWeight:'700',color:colors.forest}}>{value}</Text>{detail?<Text style={{fontSize:11,color:colors.muted}}>{detail}</Text>:null}</View>;}

const scorecardStyles = StyleSheet.create({
 columns:{flexDirection:'row',alignItems:'center',gap:8},
 row:{paddingVertical:10,borderBottomWidth:1,borderColor:'#E5E9E3',gap:4},
 line:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',columnGap:16,rowGap:4},
 heading:{...typography.caption,flex:1,color:colors.muted,fontWeight:'700'},
 score:{...typography.body,flex:1,color:colors.forest,fontVariant:['tabular-nums']},
 detail:{...typography.body,color:colors.muted},
 hole:{...typography.body,color:colors.forest,fontWeight:'700'},
 right:{textAlign:'right'},
});

function HoleScorecard({holes}:{holes:readonly FieldHole[]}){
 const {width,fontScale}=useWindowDimensions();
 const stacked=width<340*fontScale;
 return <PremiumCard>
  <Eyebrow>Hole-by-hole scorecard</Eyebrow>
  {!stacked&&<View style={scorecardStyles.columns}>
   <Text style={scorecardStyles.heading}>Hole</Text>
   <Text style={scorecardStyles.heading}>Par</Text>
   <Text style={[scorecardStyles.heading,scorecardStyles.right]}>Strokes</Text>
   <Text style={[scorecardStyles.heading,scorecardStyles.right]}>Putts</Text>
  </View>}
  {holes.map(({number,par,strokes,putts})=>{
   const description=[`Hole ${number}`,par===null?'Par unavailable':`Par ${par}`,
    strokes===null?'Strokes unrecorded':`${strokes} strokes`,putts===null?'Putts unrecorded':`${putts} putts`].join(', ');
   return <View key={number} accessible accessibilityLabel={description}
      style={[scorecardStyles.row,!stacked&&scorecardStyles.columns]}>
    {stacked?<><View style={scorecardStyles.line}>
     <Text style={scorecardStyles.hole}>Hole {number}</Text>
     <Text style={scorecardStyles.detail}>Par {par??'—'}</Text>
    </View><View style={scorecardStyles.line}>
     <Text style={scorecardStyles.detail}>{strokes??'—'} strokes</Text>
     <Text style={scorecardStyles.detail}>{putts??'—'} putts</Text>
    </View></>:<>
     <Text style={[scorecardStyles.score,scorecardStyles.hole]}>{number}</Text>
     <Text style={scorecardStyles.score}>{par??'—'}</Text>
     <Text style={[scorecardStyles.score,scorecardStyles.right]}>{strokes??'—'}</Text>
     <Text style={[scorecardStyles.score,scorecardStyles.right]}>{putts??'—'}</Text>
    </>}
   </View>;
  })}
 </PremiumCard>;
}

export function SoulGolfRoundOverview({statistics=false,readFix,trackingClubs,onMapFocus,onResumeRequested,onResumeRound,onRoundRestored,requestedResumeRoundId,onResumeRequestHandled,onSavedRoundsRead,memberId,currentMember,memberSessionCurrent,group,readCachedTeeOptions,syncRound,startRound,loadRoundHistory,onRoundIdentity,watchDeliveryStatus}:{statistics?:boolean;readFix?:GolfFixReader;trackingClubs?:readonly Club[];onMapFocus?:(active:boolean)=>void;onResumeRequested?:(round:FieldRound)=>void;onResumeRound?:()=>void;onRoundRestored?:(round:FieldRound,hole:number)=>void;requestedResumeRoundId?:string|null;onResumeRequestHandled?:(roundId:string)=>void;onSavedRoundsRead?:(rounds:readonly FieldRound[])=>void;memberId?:string;currentMember?:()=>string|null;memberSessionCurrent?:()=>boolean;group?:DeliveredGroup|null;readCachedTeeOptions?:()=>FieldRoundTeeOption[];syncRound?:(round:FieldRound,currentHole:number)=>Promise<RoundSyncResult>;startRound?:(round:FieldRound,currentHole:number)=>Promise<RoundSyncResult>;loadRoundHistory?:()=>Promise<{ok:true;value:CloudRoundHistory}|{ok:false;reason:RoundSyncResult['reason']}>;onRoundIdentity?:(value:{memberId:string;roundId:string;publicId:string;courseId:string|number;teeId:string|number;courseName:string;hole:number;par:number|null;serverReady?:boolean}|null)=>void;watchDeliveryStatus?:string}){
 const [scoringRound,setScoringRound]=useState<{id:string;mode:'edit'|'resume'}|null>(null);
 const [selectedRoundId,setSelectedRoundId]=useState<string|null>(null),[statsRoundId,setStatsRoundId]=useState<string|null>(null),[localRounds,setLocalRounds]=useState<{memberId:string;rounds:FieldRound[]}|null>(null),[localRoundsStatus,setLocalRoundsStatus]=useState<'loading'|'ready'|'unavailable'>('loading'),[cloudHistory,setCloudHistory]=useState<{memberId:string;value:CloudRoundHistory}|null>(null),[filter,setFilter]=useState<RoundFilter>('all');
 const resumeRoundId=statistics?null:requestedResumeRoundId;
 const scoringRoundId=scoringRound?.id??resumeRoundId;
 const editingRound=scoringRound?.mode==='edit';
 const restoreRound=useCallback((roundId:string)=>setScoringRound({id:roundId,mode:'edit'}),[]);
 const signedIn=!!memberId&&!!currentMember&&!!memberSessionCurrent&&currentMember()===memberId&&memberSessionCurrent();
 const handleRoundRestored=useCallback((round:FieldRound,hole:number)=>{
  setScoringRound({id:round.id,mode:'resume'});
  onResumeRequestHandled?.(round.id);
  onRoundRestored?.(round,hole);
 },[onResumeRequestHandled,onRoundRestored]);
 const openCompletedRound=useCallback((round:FieldRound)=>{
  if(!signedIn||round.memberId!==memberId||currentMember?.()!==memberId||!memberSessionCurrent?.())return;
  setLocalRounds(current=>({
   memberId:round.memberId,
   rounds:upsertFieldRound(current?.memberId===round.memberId?current.rounds:[],round,round.memberId),
  }));
  setLocalRoundsStatus('ready');
  setSelectedRoundId(round.id);
  setScoringRound(null);
  onResumeRequestHandled?.(round.id);
  onSavedRoundsRead?.([round]);
 },[signedIn,memberId,currentMember,memberSessionCurrent,onResumeRequestHandled,onSavedRoundsRead]);
 const refreshLocal=()=>{if(!memberId||!currentMember||!memberSessionCurrent||currentMember()!==memberId||!memberSessionCurrent())return;void readMemberPhoneRounds(phoneRoundsStorage,{memberId,currentMember,sessionCurrent:memberSessionCurrent}).then(rounds=>{if(currentMember()===memberId&&memberSessionCurrent()){setLocalRounds({memberId,rounds});setLocalRoundsStatus('ready');onSavedRoundsRead?.(rounds);}}).catch(()=>setLocalRoundsStatus('unavailable'));};
 useEffect(()=>{
  if(!signedIn||!memberId||!currentMember||!memberSessionCurrent||scoringRoundId)return;
  let live=true,pulling=false;
  const identity={memberId,currentMember,sessionCurrent:()=>live&&memberSessionCurrent()};
  const refresh=async()=>{
   if(!live||pulling||AppState.currentState!=='active')return;
   pulling=true;
   try{
    const rounds=await readMemberPhoneRounds(phoneRoundsStorage,identity);
    if(!identity.sessionCurrent()||currentMember()!==memberId)return;
    setLocalRounds({memberId,rounds});setLocalRoundsStatus('ready');
    onSavedRoundsRead?.(rounds);
    const synced=await reconcileManualWatchHistory(phoneRoundsStorage,identity,rounds).catch(()=>null);
    if(identity.sessionCurrent()&&currentMember()===memberId&&synced&&synced!==rounds){
     setLocalRounds({memberId,rounds:synced});
     onSavedRoundsRead?.(synced);
    }
   }catch{
    if(live)setLocalRoundsStatus('unavailable');
   }finally{pulling=false;}
  };
  void refresh();
  const listener=AppState.addEventListener('change',state=>{if(state==='active')void refresh();});
  const poll=phoneRoundsStorage?.readManualWatchScorecards?setInterval(()=>void refresh(),12_000):undefined;
  return()=>{live=false;listener.remove();if(poll!==undefined)clearInterval(poll);};
 },[memberId,currentMember,memberSessionCurrent,signedIn,scoringRoundId,onSavedRoundsRead]);
 // Authenticated read-only history refresh. A local sync acknowledgement alone never implies readback.
 useEffect(()=>{let live=true;if(!signedIn||!memberId||!loadRoundHistory)return()=>{live=false;};void loadRoundHistory().then(result=>{if(live&&result.ok&&currentMember?.()===memberId&&memberSessionCurrent?.())setCloudHistory({memberId,value:result.value});}).catch(()=>{});return()=>{live=false;};},[memberId,currentMember,memberSessionCurrent,signedIn,loadRoundHistory,scoringRoundId]);
 const rounds=useMemo(()=>signedIn&&localRounds&&localRounds.memberId===memberId?(localRounds.rounds??[]):[],[localRounds,memberId,signedIn]);
 const accountRoundCurrent=useCallback(()=>!!memberId&&currentMember?.()===memberId&&memberSessionCurrent?.()===true,[currentMember,memberId,memberSessionCurrent]);
 const manualAccountStatus=useManualRoundAccountSync(memberId,rounds,accountRoundCurrent);
 const historySyncLabel=(round:FieldRound)=>{
  if(round.publicId)return loadRoundHistory?phoneRoundPersistenceLabel(round,scoreStorageDevice):`Saved on this ${scoreStorageDevice}.`;
  const saved=manualAccountStatus(round);
  if(saved===true)return 'Saved to your Soulanova account.';
  if(saved===false)return `Saved on this ${scoreStorageDevice}. Account sync is pending.`;
  return `Saved on this ${scoreStorageDevice} · manual round`;
 };
 const visibleRounds=useMemo(()=>memberId?visibleMemberRounds(rounds,memberId):[],[rounds,memberId]);
 const selected=rounds.find(round=>round.id===selectedRoundId)??null;
 const remoteRounds=useMemo(()=>cloudHistory&&cloudHistory.memberId===memberId?cloudHistory.value.rounds:[],[cloudHistory,memberId]);
 const remoteById=useMemo(()=>new Map(remoteRounds.map(item=>[item.round.roundId,item])),[remoteRounds]);
 const orderedRounds=useMemo(()=>[...visibleRounds].sort((a,b)=>Date.parse(b.startedAt)-Date.parse(a.startedAt)),[visibleRounds]);
 const hiddenRoundCount=rounds.filter(round=>round.deletion).length;
 const filteredStats=roundHistoryStatistics(orderedRounds,filter,statsRoundId);
 const shotAccountCurrent=useCallback(()=>!!memberId&&currentMember?.()===memberId&&memberSessionCurrent?.()===true,[memberId,currentMember,memberSessionCurrent]);
 const shotHistory=useShotHistory(memberId,shotAccountCurrent,statistics&&shotHistoryAvailable);
 const visibleShotRoundIds=useMemo(()=>new Set(orderedRounds.filter(round=>filter==='all'||round.id===statsRoundId).map(round=>round.id)),[orderedRounds,filter,statsRoundId]);
 const recentShotRounds=useMemo(()=>[...new Set([...(statsRoundId&&orderedRounds.some(round=>round.id===statsRoundId&&!round.publicId)?[statsRoundId]:[]),...orderedRounds.filter(round=>!round.publicId).slice(0,3).map(round=>round.id)])].join(','),[orderedRounds,statsRoundId]);
 useEffect(()=>{
  if(!statistics||!shotHistoryAvailable||!memberId||!shotAccountCurrent()||!recentShotRounds)return;
  let live=true;
  const recover=async()=>{
   for(const roundId of recentShotRounds.split(',')){
    if(!live||!shotAccountCurrent())return;
    await recoverWatchShots({memberScope:memberId,isCurrent:()=>live&&shotAccountCurrent()},roundId).catch(()=>{});
   }
   if(live)void shotHistory.refresh();
  };
  void recover();const subscription=AppState.addEventListener('change',state=>{if(state==='active')void recover();});
  return()=>{live=false;subscription.remove();};
 },[statistics,memberId,shotAccountCurrent,recentShotRounds,shotHistory.refresh]);
 if(scoringRoundId&&memberId&&currentMember&&memberSessionCurrent){
  return <PhoneFieldScoring key={scoringRoundId} onMapFocus={onMapFocus} readFix={readFix} trackingClubs={trackingClubs}
   memberId={memberId} currentMember={currentMember} memberSessionCurrent={memberSessionCurrent}
   group={group??null} readCachedTeeOptions={readCachedTeeOptions} syncRound={syncRound} startRound={startRound}
   loadRoundHistory={loadRoundHistory} onRoundIdentity={onRoundIdentity}
   onResumeRequested={onResumeRequested} onResumeRound={onResumeRound}
   onRoundRestored={editingRound?undefined:handleRoundRestored}
   onCompletedResume={editingRound?undefined:openCompletedRound}
   watchDeliveryStatus={watchDeliveryStatus} editSavedRound={editingRound} initialRoundId={scoringRoundId}
   onExit={()=>{
    setScoringRound(null);
    if(resumeRoundId)onResumeRequestHandled?.(resumeRoundId);
    refreshLocal();
   }}/>;
 }
 const chip=(label:string,active:boolean,onPress:()=>void)=><Pressable key={label} accessibilityRole="button" accessibilityState={{selected:active}} onPress={onPress} style={{minHeight:minimumTouch,paddingHorizontal:15,justifyContent:'center',borderRadius:radii.pill,borderWidth:1,borderColor:active?colors.gold:'#CFD9D2',backgroundColor:active?colors.forest:colors.surface}}><Text style={{fontWeight:'700',color:active?colors.onDark:colors.forest}}>{label}</Text></Pressable>;
 const renderRoundCard=(round:FieldRound)=>{const facts=roundScorecardFacts(round),readback=roundReadbackState(round,remoteById.get(round.id));const completion=round.completedAt?'Completed':facts.readyToComplete?`${facts.count}/${facts.count} holes · ready to complete`:`In progress · ${facts.totals.played}/${facts.count} holes`;const syncLabel=historySyncLabel(round);return <Pressable key={round.id} accessibilityRole="button" accessibilityLabel={`${round.courseName}, ${completion}, ${facts.totals.strokes} strokes`} onPress={()=>setSelectedRoundId(round.id)} style={({pressed})=>({opacity:pressed ? .86 : 1})}><PremiumCard style={{borderLeftWidth:4,borderLeftColor:round.completedAt?colors.gold:colors.teal}}><View style={{flexDirection:'row',justifyContent:'space-between',gap:8}}><View style={{flex:1,gap:3}}><Eyebrow>{round.completedAt?'Round complete':'Round card'}</Eyebrow><Text style={{fontSize:19,fontWeight:'700',color:colors.forest}}>{round.courseName}</Text><Text style={{...typography.caption,color:colors.muted}}>{dateLabel(round.startedAt)} · {facts.count} holes · {round.teeName}</Text><GolfCoreSourceLink sourceURL={round.golfCoreSourceURL}/></View><Text style={{fontSize:22,color:colors.gold}}>›</Text></View><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}><Metric label="Strokes" value={facts.totals.played?String(facts.totals.strokes):'—'} detail={relative(facts.relativeToPar)+' to par'}/><Metric label="Putts" value={facts.puttsTotal===null?'—':String(facts.puttsTotal)}/></View><View style={{gap:3}}><Text style={{fontSize:12,fontWeight:'700',color:colors.forest}}>{completion}</Text><Text style={{fontSize:12,color:colors.muted}}>{syncLabel}</Text><Text style={{fontSize:11,color:readback==='verified'?colors.teal:readback==='mismatch'?colors.error:colors.muted}}>{round.publicId?readbackDetail(round,remoteById.get(round.id)):''}</Text></View></PremiumCard></Pressable>;};
 if(selected){
  const facts=roundScorecardFacts(selected);
  const detail=selected.deletion?`Hidden on this ${scoreStorageDevice}.`:manualAccountStatus(selected)===null?readbackDetail(selected,remoteById.get(selected.id)):null;
  return <ScrollView style={{flex:1,backgroundColor:colors.canvas}} contentContainerStyle={{padding:spacing.md,paddingBottom:128,gap:12}}><SmallAction title="‹ Back to Rounds" quiet onPress={()=>{setSelectedRoundId(null);refreshLocal();}}/><PremiumCard><Eyebrow>{selected.deletion?'Hidden round':selected.completedAt?'Completed round':'Round in progress'}</Eyebrow><Text style={{...typography.title,color:colors.forest}}>{selected.courseName}</Text><Text style={{color:colors.muted}}>{dateLabel(selected.startedAt)} · {facts.count} holes · {selected.teeName}</Text><GolfCoreSourceLink sourceURL={selected.golfCoreSourceURL}/><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}><Metric label="Total strokes" value={facts.totals.played?String(facts.totals.strokes):'—'}/><Metric label="Total putts" value={facts.puttsTotal===null?'—':String(facts.puttsTotal)}/><Metric label="Score to par" value={relative(facts.relativeToPar)} detail={facts.relativeToPar===null?'Verified par unavailable':''}/><Metric label="Round status" value={selected.completedAt?'Completed':`${facts.totals.played}/${facts.count}`}/></View><Text style={{color:colors.muted}}>{[historySyncLabel(selected),detail].filter(Boolean).join(' · ')}</Text>{selected.deletion?<Text accessibilityRole="text" style={{color:colors.error}}>This round is hidden on this {scoreStorageDevice} while removal from your account is pending. Its encrypted record is retained.</Text>:null}</PremiumCard>{quickRoundScoringEnabled()?<RoundScoreGrid round={selected}/>:<HoleScorecard holes={selected.holes.slice(0,facts.count)}/>}{!selected.deletion&&signedIn?<SmallAction title="Edit Round" onPress={()=>restoreRound(selected.id)}/>:null}{!selected.deletion&&memberId&&currentMember&&memberSessionCurrent?<DestructiveAction title="Delete Round" onPress={()=>{const confirmation=roundDeletionConfirmation(selected);Alert.alert(confirmation.title,confirmation.message,[{text:'Cancel',style:'cancel'},{text:'Delete Round',style:'destructive',onPress:()=>{void markMemberRoundDeleted(phoneRoundsStorage,{memberId,roundId:selected.id,currentMember,sessionCurrent:memberSessionCurrent}).then(()=>{setSelectedRoundId(null);refreshLocal();}).catch(error=>Alert.alert('Round not deleted',error instanceof Error?error.message:'The encrypted deletion could not be verified. Your saved round is unchanged.'));}}]);}}/>:null}</ScrollView>;}
 return <ScrollView style={{flex:1,backgroundColor:colors.canvas}} contentContainerStyle={{padding:spacing.md,paddingBottom:132,gap:12}}>
  <View style={{paddingVertical:8,gap:5}}><Eyebrow>SoulGolf · Performance</Eyebrow><Text style={{...typography.title,color:colors.forest}}>{statistics?'Your Statistics':'Round History'}</Text><Text style={{...typography.body,color:colors.muted}}>{statistics?'A clear view of completed rounds and recorded performance.':'Completed and unfinished rounds, newest first.'}</Text></View>
  {statistics&&<><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{chip('All rounds',filter==='all',()=>setFilter('all'))}{orderedRounds.filter(round=>round.completedAt).map(round=>chip(`${round.courseName} · ${dateLabel(round.completedAt!)}`,filter==='round'&&statsRoundId===round.id,()=>{setStatsRoundId(round.id);setFilter('round');}))}</View><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}><Metric label="Rounds completed" value={String(filteredStats.roundsCompleted)} detail="Only completed rounds"/><Metric label="Avg. 18-hole score" value={filteredStats.average18Strokes===null?'—':String(filteredStats.average18Strokes)} detail="Full 18-hole rounds"/><Metric label="Avg. 9-hole score" value={filteredStats.average9Strokes===null?'—':String(filteredStats.average9Strokes)} detail="9-hole rounds, separate"/><Metric label="Avg. putts · 18 holes" value={filteredStats.average18Putts===null?'—':String(filteredStats.average18Putts)} detail="Complete 18-hole rounds"/><Metric label="Avg. putts · 9 holes" value={filteredStats.average9Putts===null?'—':String(filteredStats.average9Putts)} detail="Complete 9-hole rounds"/><Metric label="Fairway accuracy" value={filteredStats.fairwayAccuracy===null?'—':`${filteredStats.fairwayAccuracy}%`} detail={filteredStats.fairwayOpportunities?`${filteredStats.fairwayOpportunities} recorded par 4/5 chances`:'No fairway entries'}/><Metric label="Greens in regulation" value={filteredStats.girRate===null?'—':`${filteredStats.girRate}%`} detail={filteredStats.girOpportunities?`${filteredStats.girOpportunities} holes calculable`:'Missing par, strokes or putts'}/></View><PremiumCard><Eyebrow>Score trend</Eyebrow>{filteredStats.trends.length?filteredStats.trends.map((item,index)=><View key={item.id} style={{flexDirection:'row',alignItems:'center',gap:9,paddingVertical:4}}><Text style={{width:86,fontSize:12,color:colors.muted}}>{dateLabel(item.date)}</Text><View style={{height:10,flex:1,backgroundColor:'#E5ECE7',borderRadius:5,overflow:'hidden'}}><View style={{height:'100%',width:`${Math.min(100,item.strokes/(item.holes===18?140:75)*100)}%`,backgroundColor:index===filteredStats.trends.length-1?colors.gold:colors.teal,borderRadius:5}}/></View><Text style={{width:44,textAlign:'right',fontWeight:'700',color:colors.forest}}>{item.strokes}</Text></View>):<Text style={{color:colors.muted}}>Trend appears after a round is completed and verified from saved hole scores.</Text>}</PremiumCard></>}
  {statistics&&shotHistoryAvailable&&<ClubShotStats records={(shotHistory.log?.records??[]).filter(record=>visibleShotRoundIds.has(record.roundId))}/>}
  <PremiumCard><View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}><Eyebrow>{statistics?'Completed performance':'Round history'}</Eyebrow><Text style={{fontSize:12,color:colors.muted}}>{orderedRounds.length} saved</Text></View>{localRoundsStatus==='loading'?<Text style={{color:colors.muted}}>Reading your encrypted rounds…</Text>:localRoundsStatus==='unavailable'?<Text style={{color:colors.error}}>Saved rounds could not be verified on this {scoreStorageDevice}. Existing data was not changed.</Text>:null}{!statistics&&hiddenRoundCount>0?<Text style={{fontSize:12,color:colors.muted}}>{hiddenRoundCount} round{hiddenRoundCount===1?' is':'s are'} hidden on this {scoreStorageDevice}. Encrypted scores are retained.</Text>:null}{statistics&&filteredStats.roundsCompleted===0?<Text style={{color:colors.muted}}>No completed rounds yet. A saved final hole remains in progress until you complete the round in Phone Scorecard.</Text>:null}{orderedRounds.length?orderedRounds.map(renderRoundCard):localRoundsStatus==='ready'?<Text style={{color:colors.muted}}>No saved rounds on this {scoreStorageDevice} yet.</Text>:null}</PremiumCard>

  <Text style={{...typography.caption,color:colors.muted}}>{cloudHistory?.memberId===memberId?`Account history refreshed. Rounds saved on this ${scoreStorageDevice} are listed above.`:`Showing rounds saved on this ${scoreStorageDevice}.`}</Text>
 </ScrollView>;
}
