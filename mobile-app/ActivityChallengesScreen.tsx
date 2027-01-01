import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Alert, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View} from 'react-native';
import type {TextInputProps} from 'react-native';
import {PremiumHeader, PREMIUM} from './PremiumUI';
import {createSoulWalkSessionId} from './soulwalkPersistence';
import {activityHealthSource, readStepTotal} from './soulwalkHealth';
import {ChallengeInviteSheet} from './soulwalk/ChallengeInviteSheet';
import {parseChallengeInviteCode, type ChallengeInviteDetails} from './soulwalk/challengeInvite';
import {supabase} from './supabase';

const modes = [['personal','Personal goal'],['competition','Compete'],['team','Team goal'],['team_competition','Team vs. Team']] as const;
const metrics = [['steps','Steps'],['workouts','Workouts'],['miles','Miles']] as const;
type Mode = typeof modes[number][0];
type Metric = typeof metrics[number][0];
type TeamNumber = 1 | 2;
type ChallengeTeam = {team_number:TeamNumber;name:string;join_code:string|null};
type Participant = {id:string; name:string; is_you:boolean; total:number|null;steps_through:string|null;team_number?:TeamNumber};
type Challenge = {id:string;title:string;mode:Mode;metric:Metric;target:number|null;start_date:string;end_date:string;
  starts_at:string;ends_at:string;owner:boolean;join_code:string|null;participants:Participant[];teams?:ChallengeTeam[];
  team_total?:number};
const isoDay = (date:Date) => date.toISOString().slice(0,10);
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

function ChallengeButton({label,onPress,secondary=false,busy=false}: {label:string;onPress:()=>void;secondary?:boolean;busy?:boolean}) {
  return <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={onPress}
    style={[styles.button,secondary&&styles.buttonSecondary,busy&&styles.disabled]}>
    <Text style={[styles.buttonText,secondary&&styles.secondaryText]}>{label}</Text>
  </TouchableOpacity>;
}

function challengeError(error:unknown) {
  const value=error as {message?:unknown;code?:unknown}|null;
  return value?.code==='PGRST202'?'Challenges are unavailable on this server.':typeof value?.message==='string'?value.message:'Something went wrong. Please try again.';
}

function combinedTotal(participants:Participant[]) {
  const totals=participants.map(member=>member.total).filter((total):total is number=>total!==null);
  return totals.length ? totals.reduce((sum,total)=>sum+total,0) : null;
}

export default function ActivityChallengesScreen({memberId,onBack,onSignIn,initialInviteCode=''}: {
  memberId:string|null;onBack:()=>void;onSignIn:()=>void;initialInviteCode?:string;
}) {
  const [view,setView]=useState<'list'|'create'|'join'>(initialInviteCode?'join':'list');
  const [mode,setMode]=useState<Mode>('personal'),[metric,setMetric]=useState<Metric>('steps');
  const [title,setTitle]=useState(''),[name,setName]=useState(''),[code,setCode]=useState(initialInviteCode),[target,setTarget]=useState('');
  const [firstTeam,setFirstTeam]=useState(''),[secondTeam,setSecondTeam]=useState('');
  const [ownerTeam,setOwnerTeam]=useState<TeamNumber>(1);
  const [start,setStart]=useState(()=>isoDay(new Date())),[end,setEnd]=useState(()=>isoDay(new Date(Date.now()+6*86400000)));
  const [now,setNow]=useState(()=>Date.now());
  const [challenges,setChallenges]=useState<Challenge[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const [teamFeatures,setTeamFeatures]=useState(false);
  const [invite,setInvite]=useState<ChallengeInviteDetails|null>(null);
  const challengeId=useRef(createSoulWalkSessionId());
  const active=useRef(false),inFlight=useRef(false),readRevision=useRef(0);
  const teamCompetition=mode==='team_competition';
  const hasGoal=mode==='personal'||mode==='team';

  const refresh=useCallback(async()=>{
    const request=++readRevision.current;
    if(!memberId||!supabase){setLoading(false);return;}
    setLoading(true);
    try{
      const {data:{user},error:authError}=await supabase.auth.getUser();
      if(authError||user?.id!==memberId)throw new Error('Sign in again to load your challenges.');
      const current=await supabase.rpc('list_soul_activity_challenges_v2');
      const hasV2=current.error?.code!=='PGRST202';
      const {data,error}=hasV2 ? current : await supabase.rpc('list_soul_activity_challenges');
      if(error)throw error;
      if(active.current&&request===readRevision.current){
        setChallenges((data??[]) as Challenge[]);
        setTeamFeatures(hasV2);
        if(!hasV2){
          setMode(previous=>previous==='team_competition'?'personal':previous);
          setMetric(previous=>previous==='miles'?'steps':previous);
        }
      }
    }catch(error){if(active.current&&request===readRevision.current)setMessage(challengeError(error));}
    finally{if(active.current&&request===readRevision.current)setLoading(false);}
  },[memberId]);

  useEffect(()=>{
    active.current=true;
    void Promise.resolve().then(refresh);
    const timer=setInterval(()=>setNow(Date.now()),30000);
    return()=>{active.current=false;clearInterval(timer)};
  },[refresh]);

  async function execute(operation:()=>Promise<void>,notice?:string){
    if(inFlight.current||!supabase||!memberId)return;
    inFlight.current=true;setBusy(true);setMessage('');
    try{
      await operation();
      if(active.current){setView('list');if(notice)setMessage(notice);await refresh();}
    }catch(error){if(active.current)setMessage(challengeError(error));}
    finally{inFlight.current=false;if(active.current)setBusy(false);}
  }

  async function call(functionName:string,params:Record<string,unknown>){
    if(!supabase)throw new Error('Account connection unavailable.');
    const {data:{user},error:authError}=await supabase.auth.getUser();
    if(authError||!memberId||user?.id!==memberId||!active.current)throw new Error('Sign in again to update your challenges.');
    const {error}=await supabase.rpc(functionName,params);
    if(error)throw error;
  }

  function openCreate(){
    challengeId.current=createSoulWalkSessionId();
    setTitle('');setTarget('');setFirstTeam('');setSecondTeam('');setOwnerTeam(1);
    setMessage('');setView('create');
  }

  function selectMode(value:Mode){
    setMode(value);
    if(value!=='team'&&metric==='miles')setMetric('steps');
  }

  function create(){
    void execute(async()=>{
      const goalInput=metric==='miles'?target.trim().replace(',','.'):target.trim();
      const goal=hasGoal?Number(goalInput):null;
      if(!title.trim()||(mode!=='personal'&&!name.trim()))throw new Error('Enter a challenge title and, for a shared challenge, your display name.');
      if(!datePattern.test(start)||!datePattern.test(end)||end<start)throw new Error('Enter valid start and end dates in YYYY-MM-DD format.');
      if(metric==='miles'){
        if(goal===null||goal<0.001||goal>1000000||!/^\d*(?:\.\d{1,3})?$/.test(goalInput)){
          throw new Error('Enter a positive mileage goal with up to three decimal places.');
        }
      }else if(goal!==null&&(!Number.isInteger(goal)||goal<1||goal>2147483647)){
        throw new Error('Enter a positive whole-number goal.');
      }
      if(teamCompetition&&(!firstTeam.trim()||!secondTeam.trim()||firstTeam.trim().toLowerCase()===secondTeam.trim().toLowerCase())){
        throw new Error('Enter two different team names.');
      }
      const details={p_id:challengeId.current,p_title:title.trim(),p_mode:mode,p_metric:metric,
        p_start:start,p_end:end,p_target:goal,p_name:mode==='personal'?'You':name.trim()};
      if(teamFeatures){
        await call('create_soul_activity_challenge_v2',{...details,p_first_team:teamCompetition?firstTeam.trim():null,
          p_second_team:teamCompetition?secondTeam.trim():null,p_owner_team:teamCompetition?ownerTeam:null});
      }else await call('create_soul_activity_challenge',details);
    },'Challenge created.');
  }

  function join(){
    void execute(async()=>{
      const inviteCode=parseChallengeInviteCode(code);
      if(!inviteCode||!name.trim())throw new Error('Enter the invite code and the name other participants will see.');
      await call(teamFeatures?'join_soul_activity_challenge_v2':'join_soul_activity_challenge',{
        p_code:inviteCode,p_name:name.trim(),
      });
      setCode('');
    },'You joined the challenge.');
  }

  function sync(challenge:Challenge){
    void execute(async()=>{
      const from=new Date(challenge.starts_at),to=new Date(Math.min(Date.now(),new Date(challenge.ends_at).getTime()));
      if(to<=from)throw new Error('This challenge has not started.');
      const steps=await readStepTotal(from,to,true);
      if(steps===null)throw new Error(`${activityHealthSource} has no step data for these dates yet.`);
      await call('sync_soul_activity_challenge_steps',{p_id:challenge.id,p_steps:steps,p_through:to.toISOString()});
    },'Step total synced.');
  }

  function leave(challenge:Challenge){
    const label=challenge.owner?'Delete challenge':'Leave challenge';
    Alert.alert(`${label}?`,challenge.owner?'This removes the challenge and its standings for everyone.':'Your name and total will be removed from this challenge.',[
      {text:'Cancel',style:'cancel'},{text:label,style:'destructive',onPress:()=>void execute(()=>call('leave_soul_activity_challenge',{p_id:challenge.id}))},
    ]);
  }

  function showInvite(challenge:Challenge,code:string,teamName?:string){
    setInvite({
      title:challenge.title, typeLabel:modes.find(([mode])=>mode===challenge.mode)?.[1]??'Challenge',
      metric:challenge.metric, target:challenge.target, startDate:challenge.start_date,
      endDate:challenge.end_date, code, teamName,
    });
  }

  const input=(label:string,value:string,change:(v:string)=>void,maxLength:number,keyboardType:TextInputProps['keyboardType']='default')=><View style={styles.field}>
    <Text style={styles.label}>{label}</Text><TextInput accessibilityLabel={label} style={styles.input} value={value} onChangeText={change}
      maxLength={maxLength} editable={!busy} autoCorrect={false} keyboardType={keyboardType} returnKeyType="done"/></View>;
  const summary=(challenge:Challenge)=>{
    const you=challenge.participants.find(member=>member.is_you);
    const total=challenge.mode==='team'?challenge.team_total??combinedTotal(challenge.participants):you?.total??null;
    const goalMet=challenge.target!==null&&total!==null&&total>=challenge.target;
    const phase=now<Date.parse(challenge.starts_at)?'Upcoming':now>=Date.parse(challenge.ends_at)?'Ended':'Active';
    const standings=(challenge.teams??[]).map(team=>{
      const members=challenge.participants.filter(member=>member.team_number===team.team_number);
      return {...team,members,total:combinedTotal(members)};
    }).sort((first,second)=>(second.total??-1)-(first.total??-1));
    const participantRow=(member:Participant)=><View key={member.id} style={styles.participant}>
      <Text style={[styles.body,styles.participantName]}>{member.is_you?`${member.name} (you)`:member.name}</Text>
      <Text style={styles.label}>{member.total===null?'Awaiting sync':member.total.toLocaleString()}</Text>
    </View>;
    const inviteButton=(inviteCode:string,teamName?:string)=><>
      <ChallengeButton label={teamName?`Share ${teamName} invite`:'Share invite'}
        onPress={()=>showInvite(challenge,inviteCode,teamName)} secondary busy={busy}/>
      <Text style={styles.label}>Invite code</Text>
      <Text selectable style={styles.meta}>{inviteCode}</Text>
    </>;
    return <View key={challenge.id} style={styles.card}>
      <Text style={styles.meta}>{modes.find(option=>option[0]===challenge.mode)?.[1]} · {challenge.metric} · {phase}</Text>
      <Text style={styles.cardTitle}>{challenge.title}</Text>
      <Text style={styles.body}>{challenge.start_date} through {challenge.end_date} UTC</Text>
      {challenge.target!==null&&<>
        <Text style={styles.total}>{total===null?'—':total.toLocaleString()} / {challenge.target.toLocaleString()} {challenge.metric}</Text>
        <View accessibilityRole="progressbar" accessibilityValue={{min:0,max:challenge.target,now:Math.min(total??0,challenge.target)}} style={styles.progress}>
          <View style={[styles.fill,{width:`${Math.min(100,(total??0)/challenge.target*100)}%`}]}/></View>
        {goalMet&&<Text style={styles.label}>Goal reached</Text>}
      </>}
      {challenge.mode==='team_competition'?standings.map(team=><View key={team.team_number} style={styles.teamStanding}>
        <View style={styles.participant}>
          <Text style={[styles.label,styles.participantName]}>{team.name}{you?.team_number===team.team_number?' (your team)':''}</Text>
          <Text style={styles.label}>{team.total===null?'—':team.total.toLocaleString()} {challenge.metric}</Text>
        </View>
        {team.members.map(participantRow)}
        {phase!=='Ended'&&team.join_code&&inviteButton(team.join_code,team.name)}
      </View>):challenge.mode!=='personal'&&challenge.participants.map(participantRow)}
      {challenge.metric==='steps'&&phase!=='Upcoming'&&<ChallengeButton label="Sync steps" onPress={()=>sync(challenge)} secondary busy={busy}/>}
      {you?.steps_through&&<Text style={styles.meta}>Your steps through {new Date(you.steps_through).toLocaleString()}</Text>}
      {phase!=='Ended'&&challenge.join_code&&inviteButton(challenge.join_code)}
      <ChallengeButton label={challenge.owner?'Delete challenge':'Leave challenge'} onPress={()=>leave(challenge)} secondary busy={busy}/>
    </View>;
  };

  return <><ScrollView style={styles.scroll} contentContainerStyle={styles.page}
    automaticallyAdjustKeyboardInsets={Platform.OS==='ios'} keyboardShouldPersistTaps="handled"
    keyboardDismissMode={Platform.OS==='ios'?'interactive':'on-drag'}>
    <PremiumHeader onBack={view==='list'?onBack:()=>{setView('list');setMessage('')}} backLabel={view==='list'?'Back':'Challenges'}/>
    <Text style={styles.title}>{view==='create'?'New challenge':view==='join'?'Join a challenge':'Challenges'}</Text>
    {!memberId?<>{<Text style={styles.body}>Sign in with your Soulanova account to create or join challenges.</Text>}<ChallengeButton label="Sign in" onPress={onSignIn}/></>:<>
      {!!message&&<Text accessibilityRole="alert" style={styles.notice}>{message}</Text>}
      {view==='list'&&<>
        <Text style={styles.body}>Set a goal on your own or with a team, or compete with other members.</Text>
        <View style={styles.actions}><ChallengeButton label="New challenge" onPress={openCreate} busy={busy||loading}/><ChallengeButton label="Join with a code" onPress={()=>{setView('join');setMessage('')}} secondary busy={busy||loading}/></View>
        <Text style={styles.meta}>Workout totals count saved Soulanova workouts. Step totals use {activityHealthSource} when you tap Sync steps.</Text>
        {teamFeatures&&<Text style={styles.meta}>Miles count the distance from saved SoulWalk walks and runs.</Text>}
        {loading?<Text accessibilityRole="status" style={styles.body}>Loading challenges…</Text>:challenges.length===0&&!message?<Text style={styles.body}>No challenges yet.</Text>:null}
        {challenges.map(summary)}
        <ChallengeButton label="Refresh challenges" onPress={()=>{setMessage('');void refresh()}} secondary busy={busy}/>
      </>}
      {view==='create'&&<View style={styles.card}>
        <Text style={styles.label}>Challenge type</Text>
        <View style={styles.actions}>{modes.filter(([value])=>teamFeatures||value!=='team_competition').map(([value,label])=><TouchableOpacity key={value} accessibilityRole="radio" accessibilityState={{checked:mode===value}}
          disabled={busy} onPress={()=>selectMode(value)} style={[styles.choice,mode===value&&styles.selected]}><Text style={styles.label}>{label}</Text></TouchableOpacity>)}</View>
        <Text style={styles.label}>What counts</Text>
        <View style={styles.actions}>{metrics.filter(([value])=>value!=='miles'||(teamFeatures&&mode==='team')).map(([value,label])=><TouchableOpacity key={value} accessibilityRole="radio" accessibilityState={{checked:metric===value}}
          disabled={busy} onPress={()=>setMetric(value)} style={[styles.choice,metric===value&&styles.selected]}><Text style={styles.label}>{label}</Text></TouchableOpacity>)}</View>
        {input('Challenge title',title,setTitle,60)}
        {input('First day (YYYY-MM-DD)',start,setStart,10)}{input('Last day (YYYY-MM-DD)',end,setEnd,10)}
        <Text style={styles.meta}>Dates use UTC. Choose up to 90 days.</Text>
        {hasGoal&&input(`Target ${metric}`,target,setTarget,12,metric==='miles'?'decimal-pad':'number-pad')}
        {teamCompetition&&<>
          {input('First team name',firstTeam,setFirstTeam,35)}
          {input('Second team name',secondTeam,setSecondTeam,35)}
          <Text style={styles.label}>Your team</Text>
          <View style={styles.actions}>{([1,2] as const).map(number=><TouchableOpacity key={number} accessibilityRole="radio"
            accessibilityState={{checked:ownerTeam===number}} disabled={busy} onPress={()=>setOwnerTeam(number)}
            style={[styles.choice,ownerTeam===number&&styles.selected]}>
            <Text style={styles.label}>{(number===1?firstTeam:secondTeam).trim()||`Team ${number}`}</Text>
          </TouchableOpacity>)}</View>
          <Text style={styles.meta}>Each team gets its own invite code. Teams compete on their combined total.</Text>
        </>}
        {mode!=='personal'&&input('Your display name',name,setName,35)}
        {mode!=='personal'&&<Text style={styles.meta}>Other participants can see your display name and challenge total. Workout details and routes are private.</Text>}
        <ChallengeButton label="Create challenge" onPress={create} busy={busy}/>
      </View>}
      {view==='join'&&<View style={styles.card}>
        {input('Invite code',code,value=>setCode(parseChallengeInviteCode(value)??value),120)}
        {input('Your display name',name,setName,35)}
        <Text style={styles.meta}>Joining shares your name and challenge total with the other participants. You can leave at any time.</Text>
        <ChallengeButton label="Join challenge" onPress={join} busy={busy||loading}/>
      </View>}
    </>}
  </ScrollView>
  {invite&&<ChallengeInviteSheet key={invite.code} invite={invite} onClose={()=>setInvite(null)}/>}
  </>;
}

const styles=StyleSheet.create({
  scroll:{flex:1},
  page:{padding:19,paddingBottom:44,gap:14,backgroundColor:'#F7F8F4',flexGrow:1},
  title:{fontSize:34,fontWeight:'800',color:PREMIUM.ink},cardTitle:{fontSize:22,fontWeight:'800',color:PREMIUM.ink},
  body:{fontSize:15,lineHeight:21,color:PREMIUM.ink},label:{fontSize:14,fontWeight:'700',color:PREMIUM.ink},
  meta:{fontSize:13,lineHeight:18,color:PREMIUM.muted},notice:{color:PREMIUM.emerald,fontWeight:'700'},
  card:{padding:15,gap:10,borderWidth:1,borderColor:PREMIUM.line,borderRadius:16,backgroundColor:PREMIUM.paper},actions:{flexDirection:'row',flexWrap:'wrap',gap:8},
  button:{borderWidth:1,borderColor:PREMIUM.emerald,backgroundColor:PREMIUM.emerald,borderRadius:10,paddingHorizontal:12,paddingVertical:11,alignItems:'center'},
  buttonSecondary:{backgroundColor:PREMIUM.paper,borderColor:PREMIUM.line},buttonText:{color:PREMIUM.paper,fontSize:15,fontWeight:'800'},
  secondaryText:{color:PREMIUM.emerald},disabled:{opacity:0.45},choice:{borderWidth:1,borderColor:PREMIUM.line,borderRadius:9,padding:10},
  selected:{borderColor:PREMIUM.emerald,backgroundColor:'#DFEFE7'},field:{gap:5},
  input:{borderWidth:1,borderColor:PREMIUM.line,borderRadius:9,padding:10,color:PREMIUM.ink},participant:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,borderBottomWidth:1,borderColor:PREMIUM.line,paddingVertical:7},
  total:{fontSize:19,fontWeight:'800',color:PREMIUM.emerald},progress:{height:8,backgroundColor:PREMIUM.line,borderRadius:8,overflow:'hidden'},fill:{height:8,backgroundColor:PREMIUM.emerald},
  participantName:{flex:1},teamStanding:{gap:8,padding:10,borderWidth:1,borderColor:PREMIUM.line,borderRadius:10},
});
