import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Alert, ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, View} from 'react-native';
import {PremiumHeader, PREMIUM} from './PremiumUI';
import {createSoulWalkSessionId} from './soulwalkPersistence';
import {activityHealthSource, readStepTotal} from './soulwalkHealth';
import {supabase} from './supabase';

const modes = [ ['personal','Personal goal'], ['competition','Compete'], ['team','Team goal'] ] as const;
const metrics = [['steps','Steps'],['workouts','Workouts']] as const;
type Mode = typeof modes[number][0];
type Metric = typeof metrics[number][0];
type Participant = {id:string; name:string; is_you:boolean; total:number|null;steps_through:string|null};
type Challenge = {id:string;title:string;mode:Mode;metric:Metric;target:number|null;start_date:string;end_date:string;
  starts_at:string;ends_at:string;owner:boolean;join_code:string|null;participants:Participant[]};
const isoDay = (date:Date) => date.toISOString().slice(0,10);
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const codePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

export default function ActivityChallengesScreen({memberId,onBack,onSignIn}: {memberId:string|null;onBack:()=>void;onSignIn:()=>void}) {
  const [view,setView]=useState<'list'|'create'|'join'>('list');
  const [mode,setMode]=useState<Mode>('personal'),[metric,setMetric]=useState<Metric>('steps');
  const [title,setTitle]=useState(''),[name,setName]=useState(''),[code,setCode]=useState(''),[target,setTarget]=useState('');
  const [start,setStart]=useState(()=>isoDay(new Date())),[end,setEnd]=useState(()=>isoDay(new Date(Date.now()+6*86400000)));
  const [now,setNow]=useState(()=>Date.now());
  const [challenges,setChallenges]=useState<Challenge[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const challengeId=useRef(createSoulWalkSessionId());
  const active=useRef(false),inFlight=useRef(false),readRevision=useRef(0);

  const refresh=useCallback(async()=>{
    const request=++readRevision.current;
    if(!memberId||!supabase){setLoading(false);return;}
    setLoading(true);
    try{
      const {data:{user},error:authError}=await supabase.auth.getUser();
      if(authError||user?.id!==memberId)throw new Error('Sign in again to load your challenges.');
      const {data,error}=await supabase.rpc('list_soul_activity_challenges');
      if(error)throw error;
      if(active.current&&request===readRevision.current)setChallenges((data??[]) as Challenge[]);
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
    challengeId.current=createSoulWalkSessionId();setTitle('');setTarget('');setMessage('');setView('create');
  }

  function create(){
    void execute(async()=>{
      const goal=mode==='competition'?null:Number(target.trim());
      if(!title.trim()||(mode!=='personal'&&!name.trim()))throw new Error('Enter a challenge title and, for a shared challenge, your display name.');
      if(!datePattern.test(start)||!datePattern.test(end)||end<start)throw new Error('Enter valid start and end dates in YYYY-MM-DD format.');
      if(goal!==null&&(!Number.isInteger(goal)||goal<1||goal>2147483647))throw new Error('Enter a positive whole-number goal.');
      await call('create_soul_activity_challenge',{p_id:challengeId.current,p_title:title.trim(),p_mode:mode,p_metric:metric,
        p_start:start,p_end:end,p_target:goal,p_name:mode==='personal'?'You':name.trim()});
    },'Challenge created.');
  }

  function join(){
    void execute(async()=>{
      if(!codePattern.test(code.trim())||!name.trim())throw new Error('Enter the full invite code and the name other participants will see.');
      await call('join_soul_activity_challenge',{p_code:code.trim(),p_name:name.trim()});setCode('');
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

  function share(challenge:Challenge){
    if(!challenge.join_code)return;
    void Share.share({message:`Join my ${challenge.title} challenge in Soulanova. Open Progress, tap Challenges, then Join with a code.\n\n${challenge.join_code}`})
      .catch(()=>setMessage('The share sheet could not open. The invite code is shown below.'));
  }

  const input=(label:string,value:string,change:(v:string)=>void,maxLength:number,numeric=false)=><View style={styles.field}>
    <Text style={styles.label}>{label}</Text><TextInput accessibilityLabel={label} style={styles.input} value={value} onChangeText={change}
      maxLength={maxLength} editable={!busy} autoCorrect={false} keyboardType={numeric?'number-pad':'default'}/></View>;
  const summary=(challenge:Challenge)=>{
    const you=challenge.participants.find(member=>member.is_you);
    const totals=challenge.participants.map(member=>member.total).filter((total):total is number=>total!==null);
    const total=challenge.mode==='team'?(totals.length?totals.reduce((sum,value)=>sum+value,0):null):you?.total??null;
    const goalMet=challenge.target!==null&&total!==null&&total>=challenge.target;
    const phase=now<Date.parse(challenge.starts_at)?'Upcoming':now>=Date.parse(challenge.ends_at)?'Ended':'Active';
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
      {challenge.mode!=='personal'&&challenge.participants.map(member=><View key={member.id} style={styles.participant}>
        <Text style={styles.body}>{member.is_you?`${member.name} (you)`:member.name}</Text>
        <Text style={styles.label}>{member.total===null?'Awaiting sync':member.total.toLocaleString()}</Text>
      </View>)}
      {challenge.metric==='steps'&&phase!=='Upcoming'&&<ChallengeButton label="Sync steps" onPress={()=>sync(challenge)} secondary busy={busy}/>}
      {you?.steps_through&&<Text style={styles.meta}>Your steps through {new Date(you.steps_through).toLocaleString()}</Text>}
      {challenge.join_code&&<><ChallengeButton label="Share invite" onPress={()=>share(challenge)} secondary busy={busy}/><Text selectable style={styles.meta}>{challenge.join_code}</Text></>}
      <ChallengeButton label={challenge.owner?'Delete challenge':'Leave challenge'} onPress={()=>leave(challenge)} secondary busy={busy}/>
    </View>;
  };

  return <ScrollView contentContainerStyle={styles.page}>
    <PremiumHeader onBack={view==='list'?onBack:()=>{setView('list');setMessage('')}} backLabel={view==='list'?'Back':'Challenges'}/>
    <Text style={styles.title}>{view==='create'?'New challenge':view==='join'?'Join a challenge':'Challenges'}</Text>
    {!memberId?<>{<Text style={styles.body}>Sign in with your Soulanova account to create or join challenges.</Text>}<ChallengeButton label="Sign in" onPress={onSignIn}/></>:<>
      {!!message&&<Text accessibilityRole="alert" style={styles.notice}>{message}</Text>}
      {view==='list'&&<>
        <Text style={styles.body}>Set a personal goal, compete with other members, or work toward one team total.</Text>
        <View style={styles.actions}><ChallengeButton label="New challenge" onPress={openCreate} busy={busy}/><ChallengeButton label="Join with a code" onPress={()=>{setView('join');setMessage('')}} secondary busy={busy}/></View>
        <Text style={styles.meta}>Workout totals count saved Soulanova workouts. Step totals use {activityHealthSource} when you tap Sync steps.</Text>
        {loading?<Text accessibilityRole="status" style={styles.body}>Loading challenges…</Text>:challenges.length===0&&!message?<Text style={styles.body}>No challenges yet.</Text>:null}
        {challenges.map(summary)}
        <ChallengeButton label="Refresh challenges" onPress={()=>{setMessage('');void refresh()}} secondary busy={busy}/>
      </>}
      {view==='create'&&<View style={styles.card}>
        <Text style={styles.label}>Challenge type</Text>
        <View style={styles.actions}>{modes.map(([value,label])=><TouchableOpacity key={value} accessibilityRole="radio" accessibilityState={{checked:mode===value}}
          disabled={busy} onPress={()=>setMode(value)} style={[styles.choice,mode===value&&styles.selected]}><Text style={styles.label}>{label}</Text></TouchableOpacity>)}</View>
        <Text style={styles.label}>What counts</Text>
        <View style={styles.actions}>{metrics.map(([value,label])=><TouchableOpacity key={value} accessibilityRole="radio" accessibilityState={{checked:metric===value}}
          disabled={busy} onPress={()=>setMetric(value)} style={[styles.choice,metric===value&&styles.selected]}><Text style={styles.label}>{label}</Text></TouchableOpacity>)}</View>
        {input('Challenge title',title,setTitle,60)}
        {input('First day (YYYY-MM-DD)',start,setStart,10)}{input('Last day (YYYY-MM-DD)',end,setEnd,10)}
        <Text style={styles.meta}>Dates use UTC. Choose up to 90 days.</Text>
        {mode!=='competition'&&input(`Target ${metric}`,target,setTarget,10,true)}
        {mode!=='personal'&&input('Your display name',name,setName,35)}
        {mode!=='personal'&&<Text style={styles.meta}>Other participants can see your display name and challenge total. Workout details and routes are private.</Text>}
        <ChallengeButton label="Create challenge" onPress={create} busy={busy}/>
      </View>}
      {view==='join'&&<View style={styles.card}>
        {input('Invite code',code,setCode,36)}{input('Your display name',name,setName,35)}
        <Text style={styles.meta}>Joining shares your name and challenge total with the other participants. You can leave at any time.</Text>
        <ChallengeButton label="Join challenge" onPress={join} busy={busy}/>
      </View>}
    </>}
  </ScrollView>;
}

const styles=StyleSheet.create({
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
});
