import { premiumStyles } from './design/styles';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Platform, SafeAreaView, ScrollView, StyleSheet,
  Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useDashboardHealth} from './useDashboardHealth';
import {sleepStatusMessage} from './dashboardHealth';
import {GARMIN_HEALTH_SETUP_GUIDANCE,HEALTH_SOURCE_AND_DUPLICATE_GUIDANCE,HEALTH_CONNECT_SETUP_GUIDANCE,HEALTH_CONNECT_SOURCE_GUIDANCE} from './wearableGuidance';
import HealthConnectWorkoutHistory from './HealthConnectWorkoutHistory';
import ActivityRings from './ActivityRings';
import {activityRingGoals,activityRingReadings,DEFAULT_ACTIVITY_GOALS} from './activityRingPresentation';
import {Ionicons} from '@expo/vector-icons';
import DashboardSettings from './DashboardSettings';
import {APPROVED_PROGRAMS} from './programLineup';
import {defaultDashboardPreferences,loadDashboardPreferences,saveDashboardPreferences,type DashboardPreferences} from './dashboardPreferences';
import {nutritionTotalsForDay,localDiaryDay,memberScopedValue,memberMeasurementsKey,normalizeLocalMeasurements,calculateBmi,displayWeight,displayHeight,emptyLocalMeasurements,type LocalMeasurements,type NutritionTotals} from './dashboardNutrition';
import {soulFuelDiaryStorageKey} from './foodScoreDiary';
import {GOAL_PROFILE_KEY_PREFIX,loadMemberNutritionGoals,memberStorageKey,type MemberNutritionGoals} from './foodDiaryUiCore';
import {TodaysNutritionSummary} from './soulfuel/TodaysNutritionSummary';
import {loadNutritionSummaryVisible,saveNutritionSummaryVisible} from './soulfuel/nutritionSummaryPreference';
import {supabase} from './supabase';
import {
  activityDateKey, buildSevenDayTrend, safeGoal, programProgress, combineMemberWorkoutHistory, combineMemberSoulWalkHistory,
  countProgramsWithActivity, programProgressSummary, additionalMetricGoalLabel, isMissingWorkoutSessionsTable,
  type SavedWorkoutSession, type StrengthWorkoutCompletion, type SavedDashboardWalk, type SavedFreestyleActivity,
} from './dashboardActivity';

const COLORS={teal:'#086B63',dark:'#173238',cream:'#F7F8F5',card:'#FFFFFF',line:'#DDE8E1',pink:'#E94F78',green:'#4E9A67',blue:'#4D88C5'};
const DEFAULT_GOALS=DEFAULT_ACTIVITY_GOALS;
type GoalKey=keyof typeof DEFAULT_GOALS;
type Goals=Record<GoalKey,number>;
type GoalDraft=Record<GoalKey,string>;
type LoadState='loading'|'ready'|'error'|'signed-out';
type WorkoutRow=SavedWorkoutSession & {workout_name:string;category:string};
type WalkRow=SavedDashboardWalk & {week_number?:number|null;walk_mode?:string|null;fitness_level?:string|null};

function formatDate(value:string|Date){
  const date=value instanceof Date?value:new Date(value);
  return Number.isFinite(date.getTime())?new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric'}).format(date):'Date unavailable';
}
function formatDuration(value:number|null|undefined){
  return typeof value==='number'&&Number.isFinite(value)&&value>=0?Math.round(value)+' min':'Duration unavailable';
}
function nutritionGoalLabel(goal:string|undefined){
  const labels:Record<string,string>={lose_weight:'Lose Weight',maintain:'Maintain',build_muscle:'Build Muscle',custom:'Custom'};
  return labels[goal??'']??'Personal target';
}
function TrendChart({trend,provider}:{trend:ReturnType<typeof buildSevenDayTrend>;provider:string}){
  const known=trend.days.flatMap(day=>day.exerciseMinutes===null?[]:[day.exerciseMinutes]);
  const scale=Math.max(30,...known,1);
  const sourceLabel=trend.source==='apple-health'
    ?`${provider} Exercise minutes · missing days stay blank`
    :trend.source==='soulanova-workouts'
      ?'Saved Soulanova workout minutes only · not combined with HealthKit or SoulWalk'
      :'Seven-day activity history unavailable';
  return <View style={styles.trendCard}>
    <View style={styles.sectionHeadingRow}><View><Text style={styles.sectionTitle}>Seven-day activity</Text><Text style={styles.sectionSubtitle}>{sourceLabel}</Text></View>{trend.source!=='unavailable'&&<Text style={styles.trendUnit}>MIN</Text>}</View>
    {trend.source==='unavailable'
      ?<Text style={styles.emptyText}>Connect {provider} or check saved workout access to see your trend.</Text>
      :<View style={styles.chartRow}>{trend.days.map(day=>{
        const height=day.exerciseMinutes===null?0:Math.max(day.exerciseMinutes===0?3:6,day.exerciseMinutes/scale*92);
        const date=new Date(day.dateKey+'T12:00:00');
        const weekday=new Intl.DateTimeFormat('en-US',{weekday:'short'}).format(date);
        return <View key={day.dateKey} style={styles.chartDay} accessibilityLabel={weekday+': '+(day.exerciseMinutes===null?'unavailable':Math.round(day.exerciseMinutes)+' minutes')}>
          <Text style={styles.chartValue}>{day.exerciseMinutes===null?'—':Math.round(day.exerciseMinutes)}</Text>
          <View style={styles.chartTrack}><View style={[styles.chartBar,{height,backgroundColor:day.exerciseMinutes===null?'#E6EBE5':COLORS.green}]}/></View><Text style={styles.chartLabel}>{weekday}</Text>
        </View>;
      })}</View>}
  </View>;
}

export default function DashboardScreen({onBack,onOpenAccount,onOpenProgram,onOpenSoulFuel,userId,email,focusProgress=false}:{onBack:()=>void;onOpenAccount:()=>void;onOpenProgram:(program:string)=>void;onOpenSoulFuel:()=>void;userId:string|null;email:string|null;focusProgress?:boolean}){
  const [workouts,setWorkouts]=useState<WorkoutRow[]>([]);
  const [walks,setWalks]=useState<WalkRow[]>([]);
  const [workoutState,setWorkoutState]=useState<LoadState>(userId?'loading':'signed-out');
  const [walkState,setWalkState]=useState<LoadState>(userId?'loading':'signed-out');
  const health=useDashboardHealth(userId,process.env.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID??null);
  const healthSummaries=health.data.summaries;
  const [preferences,setPreferences]=useState(defaultDashboardPreferences);
  const [nutrition,setNutrition]=useState<NutritionTotals|null>(null);
  const [diaryReadAt,setDiaryReadAt]=useState<string|null>(null);
  const [nutritionOwner,setNutritionOwner]=useState<string|null>(null);
  const [nutritionGoals,setNutritionGoals]=useState<MemberNutritionGoals|null>(null);
  const [nutritionGoalsOwner,setNutritionGoalsOwner]=useState<string|null>(null);
  const [nutritionGoalProfile,setNutritionGoalProfile]=useState<{goal?:string}|null>(null);
  const [nutritionSummaryVisible,setNutritionSummaryVisible]=useState(true);
  const [nutritionPreferenceOwner,setNutritionPreferenceOwner]=useState<string|null>(null);
  const [localMeasurements,setLocalMeasurements]=useState<LocalMeasurements>(emptyLocalMeasurements);
  const [measurementsOwner,setMeasurementsOwner]=useState<string|null>(null);
  const [measurementEditor,setMeasurementEditor]=useState(false);
  const [heightFeet,setHeightFeet]=useState('');
  const [heightInches,setHeightInches]=useState('');
  const [weightDraft,setWeightDraft]=useState('');
  const [systolicDraft,setSystolicDraft]=useState('');
  const [diastolicDraft,setDiastolicDraft]=useState('');
  const [measurementMessage,setMeasurementMessage]=useState('');
  const customGoals=preferences.goals;
  const [settingsOpen,setSettingsOpen]=useState(false);
  const scroll=useRef<React.ComponentRef<typeof ScrollView>>(null),progressY=useRef(0);
  useEffect(()=>{scroll.current?.scrollTo({y:focusProgress?progressY.current:0,animated:true});},[focusProgress]);
  const [goalDraft,setGoalDraft]=useState<GoalDraft>({movement:String(DEFAULT_GOALS.movement),exercise:String(DEFAULT_GOALS.exercise),stand:String(DEFAULT_GOALS.stand),steps:String(DEFAULT_GOALS.steps)});
  const [goalsReady,setGoalsReady]=useState(false);
  const [goalEditorOpen,setGoalEditorOpen]=useState(false);
  const [goalMessage,setGoalMessage]=useState('');
  const [healthDetails,setHealthDetails]=useState(false);
  const [progressExpanded,setProgressExpanded]=useState(false);

  useEffect(()=>{
    let active=true;
    const client=supabase;
    if(!userId||!client){
      void Promise.resolve().then(()=>{
        if(active){setWorkoutState('signed-out');setWalkState('signed-out');setWorkouts([]);setWalks([])}
      });
      return ()=>{active=false};
    }
    const load=async()=>{
      try{
        const [workoutResult,strengthResult,walkResult,freestyleResult]=await Promise.all([
          client.from('workout_sessions').select('id,user_id,workout_name,category,duration_minutes,completed_at').eq('user_id',userId).order('completed_at',{ascending:false}).limit(500),
          client.from('strength_workout_completions').select('completion_id,user_id,workout_id,workout_title,difficulty,duration_minutes,completed_at').eq('user_id',userId).order('completed_at',{ascending:false}).limit(500),
          client.from('soulwalk_sessions').select('id,user_id,week_number,walk_mode,fitness_level,duration_minutes,distance_miles,steps,created_at').eq('user_id',userId).order('created_at',{ascending:false}).limit(100),
          client.from('freestyle_sessions').select('id,user_id,activity_type,duration_seconds,steps,distance_miles,created_at').eq('user_id',userId).order('created_at',{ascending:false}).limit(100),
        ]);
        if(!active)return;
        if((workoutResult.error&&!isMissingWorkoutSessionsTable(workoutResult.error))||strengthResult.error){setWorkoutState('error');setWorkouts([])}
        else{
          const history=combineMemberWorkoutHistory(
            (workoutResult.error?[]:workoutResult.data??[]) as SavedWorkoutSession[],
            (strengthResult.data??[]) as StrengthWorkoutCompletion[],
            userId,
          );
          setWorkouts(history as WorkoutRow[]);setWorkoutState('ready');
        }
        if(walkResult.error||freestyleResult.error){setWalkState('error');setWalks([])}
        else{
          const history=combineMemberSoulWalkHistory(
            (walkResult.data??[]) as WalkRow[],
            (freestyleResult.data??[]) as SavedFreestyleActivity[],
            userId,
          );
          setWalks(history as WalkRow[]);setWalkState('ready');
        }
      }catch{
        if(active){setWorkoutState('error');setWalkState('error');setWorkouts([]);setWalks([])}
      }
    };
    void load();
    return ()=>{active=false};
  },[userId]);

  useEffect(()=>{
    let active=true;
    if(!userId)return()=>{active=false};
    void Promise.all([
      AsyncStorage.getItem(soulFuelDiaryStorageKey(userId)),
      AsyncStorage.getItem(memberMeasurementsKey(userId)),
      loadMemberNutritionGoals(AsyncStorage,userId),
      AsyncStorage.getItem(memberStorageKey(GOAL_PROFILE_KEY_PREFIX,userId)),
      loadNutritionSummaryVisible(AsyncStorage,userId),
    ]).then(([diaryRaw,measurementsRaw,savedNutritionGoals,profileRaw,summaryVisible])=>{
      if(!active)return;
      setNutritionOwner(userId);setMeasurementsOwner(userId);
      setNutritionGoalsOwner(userId);setNutritionGoals(savedNutritionGoals);
      try{setNutritionGoalProfile(profileRaw?JSON.parse(profileRaw):null)}catch{setNutritionGoalProfile(null)}
      setNutritionPreferenceOwner(userId);setNutritionSummaryVisible(summaryVisible);
      try{const entries=diaryRaw?JSON.parse(diaryRaw):[];if(Array.isArray(entries)){setNutrition(nutritionTotalsForDay(entries,localDiaryDay(new Date())));setDiaryReadAt(new Date().toISOString())}else setNutrition(null)}catch{setNutrition(null)}
      try{setLocalMeasurements(normalizeLocalMeasurements(measurementsRaw?JSON.parse(measurementsRaw):null))}catch{setLocalMeasurements(emptyLocalMeasurements())}
    }).catch(()=>{if(active){setNutritionOwner(userId);setMeasurementsOwner(userId);setNutrition(null);setDiaryReadAt(null);setLocalMeasurements(emptyLocalMeasurements());setMeasurementMessage('On-device wellness data could not be loaded. Existing data was left unchanged.')}});
    return()=>{active=false};
  },[userId]);

  useEffect(()=>{
    let active=true;
    if(!userId){void Promise.resolve().then(()=>{if(active)setGoalsReady(true)});return()=>{active=false};}
    loadDashboardPreferences(AsyncStorage,userId).then(next=>{
      if(active){setPreferences(next);setGoalsReady(true);}
    }).catch(()=>{if(active)setGoalMessage('Could not load your Dashboard preferences. Reopen Home to retry.');});
    return ()=>{active=false};
  },[userId]);

  const todayKey=activityDateKey(new Date())??'';
  const todaySummary=healthSummaries.find(summary=>activityDateKey(summary.date)===todayKey)??null;
  const fresh=health.data.dayKey===todayKey;
  const memberNutrition=memberScopedValue(nutrition,nutritionOwner,userId);
  const memberNutritionGoals=memberScopedValue(nutritionGoals,nutritionGoalsOwner,userId);
  const memberNutritionProfile=memberScopedValue(nutritionGoalProfile,nutritionGoalsOwner,userId);
  const memberNutritionSummaryVisible=memberScopedValue(nutritionSummaryVisible,nutritionPreferenceOwner,userId)??true;
  const memberDiaryReadAt=memberScopedValue(diaryReadAt,nutritionOwner,userId);
  const memberMeasurements=memberScopedValue(localMeasurements,measurementsOwner,userId)??emptyLocalMeasurements();
  const snapshot=activityRingReadings(todayKey,health.data);
  const goals:Goals=activityRingGoals(customGoals,todaySummary);
  const trend=useMemo(()=>buildSevenDayTrend(new Date(),healthSummaries,[],false),[healthSummaries]);

  const persistPreferences=async(next:DashboardPreferences)=>{
    if(!userId||!goalsReady)throw Error('Sign in and wait for preferences to load.');
    const saved=await saveDashboardPreferences(AsyncStorage,userId,next);
    setPreferences(saved);
  };
  const toggleNutritionSummary=async()=>{
    if(!userId||nutritionPreferenceOwner!==userId)throw Error('Sign in and wait for your nutrition preferences to load.');
    const next=!nutritionSummaryVisible;
    await saveNutritionSummaryVisible(AsyncStorage,userId,next);
    setNutritionSummaryVisible(next);setNutritionPreferenceOwner(userId);
  };
  const saveMeasurements=async()=>{
    if(!userId){setMeasurementMessage('Sign in to save measurements separately to this device for your member account.');return}
    const heightNumber=units==='metric'?Number(heightFeet):Number(heightFeet)*12+Number(heightInches||0);
    const heightCm=heightFeet.trim()===''?null:units==='metric'?heightNumber:heightNumber*2.54;
    const weightEntered=weightDraft.trim()===''?null:Number(weightDraft);
    const weightKg=weightEntered===null?null:units==='metric'?weightEntered:weightEntered/2.2046226218;
    const sysText=systolicDraft.trim(),diaText=diastolicDraft.trim();
    const systolic=sysText===''?null:Number(sysText),diastolic=diaText===''?null:Number(diaText);
    if(heightCm!==null&&(!Number.isFinite(heightCm)||heightCm<80||heightCm>250||(units==='us'&&(!/^\d+$/.test(heightFeet)||!/^(?:[0-9]|1[01])$/.test(heightInches||'0'))))){setMeasurementMessage(units==='metric'?'Enter height between 80 and 250 cm.':'Enter whole feet and 0–11 inches; supported height is 2 ft 7 in to 8 ft 2 in.');return}
    if(weightKg!==null&&(!Number.isFinite(weightKg)||weightKg<20||weightKg>500)){setMeasurementMessage(units==='metric'?'Enter weight between 20 and 500 kg.':'Enter weight between 44 and 1,102 lb.');return}
    if((sysText===''!==(diaText===''))||(systolic!==null&&(!Number.isInteger(systolic)||systolic<50||systolic>300))||(diastolic!==null&&(!Number.isInteger(diastolic)||diastolic<30||diastolic>200))){setMeasurementMessage('Enter both valid blood pressure numbers, or clear both fields.');return}
    const now=new Date().toISOString();
    const next=normalizeLocalMeasurements({version:1,heightCm,weightKg,weightAt:weightKg===null?null:now,systolic,diastolic,bloodPressureAt:systolic===null?null:now});
    try{await AsyncStorage.setItem(memberMeasurementsKey(userId),JSON.stringify(next));setMeasurementsOwner(userId);setLocalMeasurements(next);setMeasurementMessage('Measurements saved on this device for this member.');}
    catch{setMeasurementMessage('Could not save measurements. Existing values were left unchanged.')}
  };
  const editGoals=()=>{
    setGoalDraft({movement:String(goals.movement),exercise:String(goals.exercise),stand:String(goals.stand),steps:String(goals.steps)});
    setGoalMessage('');setGoalEditorOpen(value=>!value);
  };
  const saveGoals=async()=>{
    if(!goalsReady){setGoalMessage('Loading your saved goals…');return}
    const next={
      movement:safeGoal(goalDraft.movement,100,3000),
      exercise:safeGoal(goalDraft.exercise,5,300),
      stand:safeGoal(goalDraft.stand,1,24),
      steps:safeGoal(goalDraft.steps,1,100000),
    };
    if(next.movement===null||next.exercise===null||next.stand===null||next.steps===null){
      setGoalMessage('Enter whole-number goals: 100–3,000 kcal, 5–300 minutes, 1–24 hours, and 1–100,000 steps.');return;
    }
    const saved={movement:next.movement,exercise:next.exercise,stand:next.stand,steps:next.steps};
    try{
      await persistPreferences({...preferences,goals:saved});
      setGoalMessage('Goals saved on this device for this member.');setGoalEditorOpen(false);
    }catch{setGoalMessage('Goals could not be saved. Sign in and check device storage, then retry.')}
  };

  const healthProvider=Platform.OS==='ios'?'Apple Health':'Health Connect';
  const readingSource=(reading:typeof health.data.heartRate)=>reading
    ?healthProvider+' · '+new Date(reading.date).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
    :healthProvider;
  const units=preferences.units;
  const healthChecked=health.updatedAt?'checked '+new Date(health.updatedAt).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):'not refreshed';
  const dailyHealthSource=`${healthProvider} · today · ${healthChecked}`;
  const diarySource=memberDiaryReadAt?'SoulFuel diary · this device · read '+new Date(memberDiaryReadAt).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):'SoulFuel diary · this device';
  const weightKg=health.data.weight?.value??memberMeasurements.weightKg;
  const weightSource=health.data.weight?readingSource(health.data.weight):weightKg!==null?'Manually entered · this device'+(memberMeasurements.weightAt?' · '+new Date(memberMeasurements.weightAt).toLocaleString():''):`${healthProvider} weight or manual entry`;
  const bmi=calculateBmi(weightKg,memberMeasurements.heightCm);
  const bp=memberMeasurements.systolic!==null&&memberMeasurements.diastolic!==null?`${memberMeasurements.systolic}/${memberMeasurements.diastolic}`:null;
  const metrics=[
    {id:'steps',label:'Steps',value:fresh?health.data.steps:null,unit:'steps',source:dailyHealthSource},
    {id:'heartRate',label:'BPM',value:health.data.heartRate?.value??null,unit:'bpm',source:readingSource(health.data.heartRate)},
    {id:'foodCalories',label:'Calories eaten',value:memberNutrition?.calories??null,unit:'kcal',source:diarySource},
    {id:'protein',label:'Protein',value:memberNutrition?.protein??null,unit:'g',source:diarySource},
    {id:'carbs',label:'Carbs',value:memberNutrition?.carbs??null,unit:'g',source:diarySource},
    {id:'exercise',label:'Exercise minutes',value:snapshot.exerciseMinutes,unit:'min',source:dailyHealthSource},
    {id:'fat',label:'Fat',value:memberNutrition?.fat??null,unit:'g',source:diarySource},
    {id:'distance',label:'Distance',value:fresh&&health.data.distance!==null?(units==='us'?health.data.distance:health.data.distance*1.609344):null,unit:units==='us'?'mi':'km',source:dailyHealthSource},
    {id:'weight',label:'Weight',value:displayWeight(weightKg,units),unit:units==='us'?'lb':'kg',source:weightSource},
    {id:'bmi',label:'BMI',value:bmi,unit:'',source:weightKg!==null&&memberMeasurements.heightCm?'Derived from '+(health.data.weight?healthProvider+' weight':'manual weight')+' + manually entered height · on this device':'Requires a weight reading and your height'},
    {id:'bloodPressure',label:'Blood pressure',value:null as number|null,unit:'mmHg',source:bp?(memberMeasurements.bloodPressureAt?'Manually entered · '+new Date(memberMeasurements.bloodPressureAt).toLocaleString():'Manually entered'): 'Manual reading · not entered',display:bp},
    {id:'sleep',label:'Sleep',value:health.data.sleep,unit:'hr',source:`${healthProvider} · asleep intervals · last 24h · ${healthChecked}`},
    {id:'activeCalories',label:'Exercise calories',value:snapshot.activeCalories,unit:'kcal',source:`${healthProvider} · active energy · today · ${healthChecked}`},
    {id:'restingHeartRate',label:'Resting heart rate',value:health.data.restingHeartRate?.value??null,unit:'bpm',source:readingSource(health.data.restingHeartRate)},
  ];
  const programs=APPROVED_PROGRAMS.map(program=>program.title);
  const uniqueWalks=[...new Map(walks.map(walk=>[walk.id,walk])).values()];
  const programsWithActivity=countProgramsWithActivity(programs,workouts,uniqueWalks);
  const progressSummary=programProgressSummary(workoutState,walkState,programsWithActivity);

  return <SafeAreaView style={styles.safe}>
    <ScrollView ref={scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.topBar}>
        <TouchableOpacity accessibilityRole="button" onPress={onBack} style={styles.backButton}><Text style={styles.backText}>‹ Programs</Text></TouchableOpacity>
        <Text style={styles.brand}>SOULANOVA</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Dashboard Settings" disabled={!userId||!goalsReady} onPress={()=>setSettingsOpen(true)} style={styles.healthDetailsButton}><Ionicons name="options-outline" size={21} color={COLORS.teal}/></TouchableOpacity>
      </View>
      <View style={styles.intro}>
        <Text style={styles.eyebrow}>YOUR PERSONAL WELLNESS SPACE</Text>
        <View style={styles.titleRow}><Text style={styles.title}>My Dashboard</Text>
        <TouchableOpacity accessibilityRole="button" onPress={onOpenAccount} style={styles.accountButton}><Ionicons name="person-outline" size={17} color={COLORS.teal}/><Text style={styles.accountText}>Account</Text></TouchableOpacity>
        </View>
        <Text style={styles.subtitle}>{formatDate(new Date())+' · Your daily wellbeing, at a glance.'}</Text>
      </View>

      {((Platform.OS==='ios'&&preferences.rings)||(Platform.OS==='android')||(userId&&nutritionPreferenceOwner===userId))&&<View style={styles.dailyWellnessCard}>
        <View style={styles.cardHeader}>
          <View style={styles.flex}><Text style={styles.eyebrow}>YOUR DAY</Text><Text style={styles.cardTitle}>Daily Wellness</Text></View>
          {Platform.OS==='ios'&&preferences.rings&&<TouchableOpacity accessibilityRole="button" accessibilityLabel={goalEditorOpen?'Close Activity Rings goal editor':'Edit Activity Rings goals'} accessibilityState={{expanded:goalEditorOpen}} onPress={editGoals} style={styles.smallButton}><Text style={styles.smallButtonText}>{goalEditorOpen?'Close':'Edit Goals'}</Text></TouchableOpacity>}
        </View>
        {Platform.OS==='ios'&&preferences.rings&&<ActivityRings snapshot={snapshot} goals={goals}/>}
        {Platform.OS==='android'&&<View style={styles.androidActivityCard}>
          <Text style={styles.cardTitle}>Today’s activity · Health Connect</Text>
          <Text style={styles.metricSource}>Steps {health.data.steps===null?'—':Math.round(health.data.steps)} · Distance {health.data.distance===null?'—':health.data.distance.toFixed(2)+' mi'} · Active calories {health.data.calories===null?'—':Math.round(health.data.calories)+' kcal'}</Text>
          <Text style={styles.metricSource}>Health Connect does not provide Apple Move or Stand rings.</Text>
        </View>}
        {goalEditorOpen&&<View style={styles.goalEditor}>
          <Text style={styles.goalEditorTitle}>Daily goals</Text>
          <Text style={styles.goalEditorNote}>Goals are saved locally for this member; they are not sent to Supabase.</Text>
          {([
            ['movement','Movement · kcal',100,3000],
            ['exercise','Exercise · minutes',5,300],
            ['stand','Stand · hours',1,24],
            ['steps','Steps · daily goal',1,100000],
          ] as const).map(([key,label])=><View key={key} style={styles.goalInputRow}>
            <Text style={styles.goalLabel}>{label}</Text>
            <TextInput value={goalDraft[key]} onChangeText={value=>setGoalDraft(previous=>({...previous,[key]:value}))}
              keyboardType="number-pad" accessibilityLabel={label} style={styles.goalInput} maxLength={6} placeholder="Set a goal"/>
          </View>)}
          <TouchableOpacity accessibilityRole="button" onPress={()=>void saveGoals()} style={styles.saveGoalButton}><Text style={styles.saveGoalText}>Save goals</Text></TouchableOpacity>
          {!!goalMessage&&<Text accessibilityRole="text" style={styles.goalMessage}>{goalMessage}</Text>}
        </View>}
        {userId&&nutritionPreferenceOwner===userId&&<TodaysNutritionSummary embedded
        caloriesLogged={memberNutrition?memberNutrition.calories:memberDiaryReadAt?0:null}
        calorieGoal={memberNutritionGoals?.calories??null}
        proteinLogged={memberNutrition?memberNutrition.protein:memberDiaryReadAt?0:null}
        proteinGoal={memberNutritionGoals?.protein??null}
        selectedGoalLabel={memberNutritionGoals&&(memberNutritionGoals.calories||memberNutritionGoals.protein)
          ?`Saved active goal · ${nutritionGoalLabel(memberNutritionProfile?.goal)}`
          :'No saved active goal'}
        visible={memberNutritionSummaryVisible}
        onToggleVisibility={()=>void toggleNutritionSummary().catch(()=>setMeasurementMessage('Nutrition card preference could not be saved.'))}
        onOpenSoulFuel={onOpenSoulFuel}
      />}
      </View>}

      <View style={styles.metricGrid}>
        {preferences.order.filter(id=>!preferences.hidden.includes(id)).map(id=>{
          const metric=metrics.find(item=>item.id===id);if(!metric)return null;
          const unavailable=metric.id==='bloodPressure'?!metric.display:metric.value===null;
          const display=metric.display??(metric.value===null?'—':metric.value.toLocaleString('en-US',{maximumFractionDigits:['mi','km','kg','lb','hr','g'].includes(metric.unit)||metric.id==='bmi'?1:0}));
          return <View key={metric.id} style={styles.metricCard}>
            <Text style={styles.metricLabel}>{metric.label}</Text>
            <Text style={[styles.metricValue,unavailable&&styles.metricUnavailable]}>{display}<Text style={styles.metricUnit}> {metric.unit}</Text></Text>
            <Text style={styles.metricSource}>{unavailable?'Unavailable · '+metric.source:metric.source}</Text>
            {metric.id==='steps'&&<Text style={styles.metricSource}>Daily goal · {goals.steps.toLocaleString()} steps</Text>}
            {additionalMetricGoalLabel(metric.id,preferences.goals[metric.id as keyof typeof preferences.goals],metric.unit)&&<Text style={styles.metricSource}>{additionalMetricGoalLabel(metric.id,preferences.goals[metric.id as keyof typeof preferences.goals],metric.unit)}</Text>}
            {metric.id==='foodCalories'&&memberNutrition&&<Text style={styles.metricSource}>{memberNutrition.entryCount} logged {memberNutrition.entryCount===1?'entry':'entries'} · not exercise calories</Text>}
          </View>;
        })}
      </View>

      <View style={styles.measurementCard}>
        <View style={styles.sectionHeadingRow}><View style={styles.flex}><Text style={styles.cardTitle}>Your measurements</Text><Text style={styles.metricSource}>Manual values stay on this device under your member ID. Imported Apple Health weight takes priority over manual weight.</Text></View><TouchableOpacity accessibilityRole="button" onPress={()=>{if(!measurementEditor){const h=memberMeasurements.heightCm;if(h){if(units==='metric'){setHeightFeet(String(Math.round(h)));setHeightInches('')}else{const total=Math.round(h/2.54);setHeightFeet(String(Math.floor(total/12)));setHeightInches(String(total%12))}}else{setHeightFeet('');setHeightInches('')}setWeightDraft(memberMeasurements.weightKg===null?'':String(Number((units==='us'?memberMeasurements.weightKg*2.2046226218:memberMeasurements.weightKg).toFixed(1))));setSystolicDraft(memberMeasurements.systolic?String(memberMeasurements.systolic):'');setDiastolicDraft(memberMeasurements.diastolic?String(memberMeasurements.diastolic):'')}setMeasurementMessage('');setMeasurementEditor(value=>!value)}} style={styles.smallButton}><Text style={styles.smallButtonText}>{measurementEditor?'Close':'Edit'}</Text></TouchableOpacity></View>
        {!measurementEditor&&<Text style={styles.metricSource}>Height: {displayHeight(memberMeasurements.heightCm,units)??'Not entered'} · Manual weight: {memberMeasurements.weightKg===null?'Not entered':displayWeight(memberMeasurements.weightKg,units)+' '+(units==='us'?'lb':'kg')} · Blood pressure: {bp??'Not entered'}</Text>}
        {measurementEditor&&<>
          <Text style={styles.goalLabel}>Height ({units==='metric'?'cm':'feet and inches'})</Text>
          {units==='metric'?<TextInput accessibilityLabel="Height in centimeters" keyboardType="decimal-pad" value={heightFeet} onChangeText={setHeightFeet} placeholder="e.g. 170" style={styles.goalInput}/>:<View style={styles.measurementInputRow}><TextInput accessibilityLabel="Height feet" keyboardType="number-pad" value={heightFeet} onChangeText={setHeightFeet} placeholder="ft" style={styles.goalInput}/><TextInput accessibilityLabel="Height inches" keyboardType="number-pad" value={heightInches} onChangeText={setHeightInches} placeholder="in" style={styles.goalInput}/></View>}
          <Text style={styles.goalLabel}>Manual weight ({units==='metric'?'kg':'lb'})</Text><TextInput accessibilityLabel="Manual weight" keyboardType="decimal-pad" value={weightDraft} onChangeText={setWeightDraft} placeholder="Optional" style={styles.goalInput}/>
          <Text style={styles.goalLabel}>Blood pressure (mmHg), measured manually</Text><View style={styles.measurementInputRow}><TextInput accessibilityLabel="Systolic blood pressure" keyboardType="number-pad" value={systolicDraft} onChangeText={setSystolicDraft} placeholder="Systolic" style={styles.goalInput}/><Text style={styles.goalLabel}>/</Text><TextInput accessibilityLabel="Diastolic blood pressure" keyboardType="number-pad" value={diastolicDraft} onChangeText={setDiastolicDraft} placeholder="Diastolic" style={styles.goalInput}/></View>
          <TouchableOpacity accessibilityRole="button" onPress={()=>void saveMeasurements()} style={styles.saveGoalButton}><Text style={styles.saveGoalText}>Save on this device</Text></TouchableOpacity>
          {!!measurementMessage&&<Text accessibilityRole="alert" style={styles.goalMessage}>{measurementMessage}</Text>}
        </>}
      </View>

      <View style={styles.quickPrograms}>{programs.map(program=><TouchableOpacity accessibilityRole="button" key={program} onPress={()=>onOpenProgram(program)} style={styles.smallButton}><Text style={styles.smallButtonText}>{program}</Text></TouchableOpacity>)}</View>
      <View style={styles.healthBanner}>
        <View style={styles.flex}><Text style={styles.healthBannerTitle}>{healthProvider}</Text><Text style={styles.metricSource}>{!health.available?'Unavailable on this device':health.loading?'Refreshing…':health.requested?'On-device readings · access requested':'Choose health readings'}</Text></View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${healthProvider} connection details`} accessibilityState={{expanded:healthDetails}} onPress={()=>setHealthDetails(value=>!value)} style={styles.healthDetailsButton}><Ionicons name="information-circle-outline" size={21} color={COLORS.teal}/></TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" onPress={health.requested?()=>void health.refresh():health.connect} disabled={health.loading||!health.available} style={styles.smallButton}><Text style={styles.smallButtonText}>{health.requested?'Refresh':'Connect'}</Text></TouchableOpacity>
      </View>
      {healthDetails&&<View style={styles.healthDetails}><TouchableOpacity accessibilityRole="button" onPress={health.connect} disabled={health.loading||!health.available} style={styles.smallButton}><Text style={styles.smallButtonText}>Choose {healthProvider} access</Text></TouchableOpacity><Text style={styles.healthMessage}>{health.message}</Text><Text style={styles.healthMessage}>{sleepStatusMessage(health.data.sleepStatus,healthProvider)}</Text><Text style={styles.sourceNote}>{healthProvider} readings stay on this device. Sleep shows merged asleep intervals in the last 24 hours. Saved activity is shown separately in program progress. Missing data or denied read access stays unavailable.</Text>{Platform.OS==='ios'?<><Text style={styles.sourceNote}>{GARMIN_HEALTH_SETUP_GUIDANCE}</Text><Text style={styles.sourceNote}>{HEALTH_SOURCE_AND_DUPLICATE_GUIDANCE}</Text></>:<><Text style={styles.sourceNote}>{HEALTH_CONNECT_SETUP_GUIDANCE}</Text><Text style={styles.sourceNote}>{HEALTH_CONNECT_SOURCE_GUIDANCE}</Text></>}</View>}

      <View onLayout={event=>{progressY.current=event.nativeEvent.layout.y;if(focusProgress)scroll.current?.scrollTo({y:progressY.current,animated:false});}} style={styles.card}>
        <TouchableOpacity accessibilityRole="button" accessibilityState={{expanded:progressExpanded}} accessibilityLabel={`Program progress. ${progressSummary}. ${progressExpanded?'Collapse':'Expand'} details`} onPress={()=>setProgressExpanded(value=>!value)} style={styles.progressHeader}>
          <View style={styles.flex}><Text style={styles.eyebrow}>YOUR PRACTICE</Text><Text style={styles.cardTitle}>Program progress</Text><Text style={styles.historySub}>{progressSummary}</Text></View>
          <Ionicons name={progressExpanded?'chevron-up':'chevron-down'} size={20} color={COLORS.teal}/>
        </TouchableOpacity>
        {progressExpanded&&<>
        <Text style={styles.programNote}>Saved history · up to 100 recent walks and 1,000 workout records</Text>
        {programs.map(program=>{
          const isWalk=program==='SoulWalk';
          const state=isWalk?walkState:workoutState;
          const progress=programProgress(workouts,program==='SoulStrength'?'Strength':program);
          const count=isWalk?uniqueWalks.length:progress.count;
          const walkMinutes=uniqueWalks.flatMap(walk=>typeof walk.duration_minutes==='number'&&Number.isFinite(walk.duration_minutes)&&walk.duration_minutes>=0?[walk.duration_minutes]:[]);
          const minutes=isWalk?(walkMinutes.length?walkMinutes.reduce((sum,walk)=>sum+walk,0):null):progress.minutes;
          const detail=state==='signed-out'?'Sign in to view saved progress'
            :state==='loading'?'Loading saved progress…'
            :state==='error'?'Saved progress unavailable'
            :count===0?'No saved sessions'
            :count+' saved '+(count===1?'session':'sessions')+(minutes===null?'':' · '+formatDuration(minutes));
          return <TouchableOpacity accessibilityRole="button" accessibilityLabel={'Open '+program} key={program} onPress={()=>onOpenProgram(program)} style={styles.programRow}>
            <View style={styles.programMark}><Ionicons name={isWalk?'footsteps-outline':program==='Meditation'?'leaf-outline':'body-outline'} size={18} color={COLORS.teal}/></View>
            <View style={styles.flex}><Text style={styles.historyTitle}>{program}</Text><Text style={styles.historySub}>{detail}</Text></View>
            {state==='ready'&&<Text style={styles.programSource}>Saved{ '\n' }Soulanova</Text>}
          </TouchableOpacity>;
        })}
        </>}
      </View>

      <TrendChart trend={trend} provider={healthProvider}/>

      <TouchableOpacity accessibilityRole="button" onPress={onBack} style={styles.programsButton}><Text style={styles.programsButtonText}>Explore Soulanova programs</Text></TouchableOpacity>
      {Platform.OS==='android'&&<HealthConnectWorkoutHistory key={userId||'signed-out'} memberId={userId}/>}
      <Text style={styles.footerNote}>Health measurements come from {healthProvider} on this {Platform.OS==='ios'?'iPhone':'device'}. Program progress uses your saved Soulanova history. Unavailable measurements are never estimated.</Text>
    </ScrollView>
    {settingsOpen&&<DashboardSettings preferences={preferences} goals={preferences.goals} nutritionSummaryVisible={memberNutritionSummaryVisible} onToggleNutritionSummary={toggleNutritionSummary} onClose={()=>setSettingsOpen(false)} onSave={persistPreferences}/>}
  </SafeAreaView>;
}

const styles=StyleSheet.create(premiumStyles({
  measurementCard:{backgroundColor:COLORS.card,borderRadius:18,padding:16,borderWidth:1,borderColor:COLORS.line,gap:9},measurementInputRow:{flexDirection:'row',alignItems:'center',gap:8},androidActivityCard:{backgroundColor:'#F0F5EF',borderRadius:12,padding:11,borderWidth:1,borderColor:'#DCE8DD',gap:5},
  quickPrograms:{flexDirection:'row',flexWrap:'wrap',gap:8},
  metricGrid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',rowGap:10},
  metricCard:{width:'48.5%',padding:13,borderRadius:16,backgroundColor:COLORS.card,borderWidth:1,borderColor:COLORS.line},
  metricLabel:{color:'#51685D',fontSize:12,fontWeight:'600'},
  metricValue:{marginTop:6,color:COLORS.dark,fontSize:24,fontWeight:'800',fontVariant:['tabular-nums']},
  metricUnavailable:{color:'#A0ADA5'},
  metricUnit:{fontSize:12,fontWeight:'500',color:'#74847A'},
  metricSource:{marginTop:3,color:'#74847A',fontSize:10,lineHeight:14},
  healthBanner:{flexDirection:'row',alignItems:'center',gap:6,paddingHorizontal:12,paddingVertical:8,borderRadius:14,backgroundColor:'#EAF1E8'},
  healthBannerTitle:{color:COLORS.teal,fontSize:12,fontWeight:'800'},
  healthDetailsButton:{minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center'},
  healthDetails:{paddingHorizontal:12,paddingBottom:8},
  progressHeader:{minHeight:50,flexDirection:'row',alignItems:'center',gap:10},
  programRow:{flexDirection:'row',alignItems:'center',gap:10,paddingVertical:10,borderTopWidth:1,borderTopColor:'#ECF0EA'},
  programMark:{width:34,height:34,borderRadius:11,backgroundColor:'#F0F5EF',alignItems:'center',justifyContent:'center'},
  programNote:{color:'#74847A',fontSize:10,marginBottom:10},
  programSource:{color:'#809086',fontSize:9,textAlign:'right',lineHeight:13},
  safe:{flex:1,backgroundColor:COLORS.cream},
  content:{paddingHorizontal:16,paddingTop:8,paddingBottom:32,gap:12},
  titleRow:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:4},
  topBar:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',minHeight:42},
  backButton:{minWidth:72,paddingVertical:10},
  backText:{color:COLORS.teal,fontSize:15,fontWeight:'700'},
  brand:{color:COLORS.teal,fontSize:12,fontWeight:'900',letterSpacing:1},
  accountButton:{minHeight:44,flexDirection:'row',alignItems:'center',justifyContent:'flex-end',gap:7,paddingHorizontal:6},
  accountText:{color:COLORS.teal,fontSize:13,fontWeight:'700'},
  intro:{paddingTop:8,paddingBottom:2},
  eyebrow:{color:COLORS.teal,fontSize:10,fontWeight:'800',letterSpacing:1.5},
  title:{marginTop:5,color:COLORS.dark,fontSize:28,fontWeight:'800'},
  subtitle:{marginTop:5,color:'#698077',fontSize:14,lineHeight:21},
  card:{backgroundColor:COLORS.card,borderRadius:20,padding:18,borderWidth:1,borderColor:COLORS.line,shadowColor:'#153a33',shadowOpacity:.05,shadowRadius:12,shadowOffset:{width:0,height:4},elevation:2},
  dailyWellnessCard:{backgroundColor:COLORS.card,borderRadius:20,padding:14,borderWidth:1,borderColor:COLORS.line,shadowColor:'#153a33',shadowOpacity:.05,shadowRadius:10,shadowOffset:{width:0,height:3},elevation:2},
  cardHeader:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,marginBottom:14},
  flex:{flex:1,minWidth:0},
  cardTitle:{marginTop:3,color:COLORS.dark,fontSize:18,fontWeight:'800'},
  smallButton:{minHeight:44,justifyContent:'center',paddingHorizontal:12,paddingVertical:9,borderRadius:20,borderWidth:1,borderColor:'#B7D0C4'},
  smallButtonText:{color:COLORS.teal,fontSize:12,fontWeight:'800'},
  sourceNote:{marginTop:12,color:'#72857B',fontSize:11,lineHeight:16},
  healthMessage:{marginTop:8,color:'#587366',fontSize:11,lineHeight:16},
  goalEditor:{marginTop:14,padding:14,borderRadius:15,backgroundColor:'#F0F5EF',borderWidth:1,borderColor:'#DCE8DD'},
  goalEditorTitle:{color:COLORS.dark,fontSize:16,fontWeight:'800'},
  goalEditorNote:{marginTop:4,marginBottom:8,color:'#6F8176',fontSize:10,lineHeight:15},
  goalInputRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12,paddingVertical:7},
  goalLabel:{flex:1,color:'#38564A',fontSize:12,fontWeight:'700'},
  goalInput:{width:96,paddingHorizontal:11,paddingVertical:8,borderRadius:10,borderWidth:1,borderColor:'#C6D7CA',backgroundColor:'#FFFFFF',color:COLORS.dark,textAlign:'right',fontSize:15,fontWeight:'700'},
  saveGoalButton:{alignSelf:'flex-start',marginTop:10,paddingHorizontal:16,paddingVertical:11,borderRadius:22,backgroundColor:COLORS.teal},
  saveGoalText:{color:'#FFFFFF',fontSize:12,fontWeight:'800'},
  goalMessage:{marginTop:8,color:'#567963',fontSize:11},
  trendCard:{padding:17,borderRadius:19,backgroundColor:'#EAF1E8',borderWidth:1,borderColor:'#D4E2D4'},
  sectionHeadingRow:{flexWrap:'wrap',flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
  sectionTitle:{color:COLORS.dark,fontSize:18,fontWeight:'800'},
  sectionSubtitle:{marginTop:4,color:'#74847A',fontSize:10,lineHeight:15},
  trendUnit:{color:'#718276',fontSize:10,fontWeight:'900',letterSpacing:1},
  chartRow:{flexDirection:'row',alignItems:'flex-end',justifyContent:'space-between',gap:4,marginTop:16},
  chartDay:{flex:1,minWidth:0,alignItems:'center',gap:5},
  chartValue:{minHeight:14,color:'#687B6F',fontSize:9,fontWeight:'700'},
  chartTrack:{width:20,height:92,justifyContent:'flex-end',alignItems:'center',borderRadius:8,backgroundColor:'#DDE8DD',overflow:'hidden'},
  chartBar:{width:'100%',borderRadius:8,minHeight:0},
  chartLabel:{color:'#728378',fontSize:9},
  emptyText:{paddingVertical:12,color:'#74847B',fontSize:13,lineHeight:19},
  historyTitle:{color:'#344F43',fontSize:13,fontWeight:'800'},
  historySub:{marginTop:4,color:'#7A887F',fontSize:10,lineHeight:15},
  programsButton:{alignItems:'center',paddingVertical:15,borderRadius:16,backgroundColor:COLORS.teal},
  programsButtonText:{color:'#FFFFFF',fontSize:14,fontWeight:'800'},
  footerNote:{paddingHorizontal:5,color:'#89958B',fontSize:10,lineHeight:15,textAlign:'center'},
},{"title":"title","subtitle":"body","backButton":"back","backText":"backLabel","card":"surface","trendCard":"surface","measurementCard":"surface","cardTitle":"section","sectionTitle":"section","programsButton":"primary","programsButtonText":"primaryText","sourceNote":"caption","metricSource":"caption"}));
