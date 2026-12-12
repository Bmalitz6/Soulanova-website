import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Alert,AppState,Platform,StyleSheet,Text,TouchableOpacity,View} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Health from '@appeeky/expo-healthkit';
import {watchWorkoutHistory,type WatchHistoryEntry} from './watchWorkoutHistory';
import {subscribeWatchWorkout,type WatchEvent} from './watchWorkoutBridge';
const accessKey='soulanova-watch-workout-history-access-v1';
export default function WatchWorkoutHistory(){
 const [entries,setEntries]=useState<WatchHistoryEntry[]>([]),[message,setMessage]=useState('Choose read access to show SoulWalk workouts recorded on this Watch and synced to Apple Health.'),[busy,setBusy]=useState(false),[requested,setRequested]=useState(false);
 const mounted=useRef(false),reading=useRef(false),hasRequested=useRef(false),lastRead=useRef(0);
 const [available]=useState(()=>{try{return Platform.OS==='ios'&&Health.isAvailable();}catch{return false;}});
 const refresh=useCallback(async()=>{
  if(!mounted.current||!available||!hasRequested.current||reading.current)return;
  reading.current=true;setBusy(true);
  try{
   const now=new Date(),from=new Date(now);from.setDate(from.getDate()-90);
   const samples=await Health.queryWorkouts({from,to:now,limit:100,ascending:false,activityType:Health.WorkoutActivityType.walking,sources:['com.soulanova.wellness.watchkitapp']});
   if(!mounted.current)return;
   const next=watchWorkoutHistory(samples,now);setEntries(next);lastRead.current=Date.now();
   setMessage(next.length?'Latest 100 workouts in 90 days · on this iPhone only.':'No readable SoulWalk Watch workouts yet. Allow Workouts read access, then wait for Watch-to-Health sync and Refresh. HealthKit does not disclose read denials.');
  }catch{if(mounted.current)setMessage('Apple Health history could not be read. Unlock your iPhone, check Workouts access, then Refresh.');}
  finally{reading.current=false;if(mounted.current)setBusy(false);}
 },[available]);
 useEffect(()=>{
  mounted.current=true;
  if(available)void AsyncStorage.getItem(accessKey).then(value=>{if(!mounted.current)return;hasRequested.current=value==='true';setRequested(value==='true');if(hasRequested.current)void refresh();}).catch(()=>{});
  const subscription=AppState.addEventListener('change',state=>{if(state==='active'&&Date.now()-lastRead.current>30_000)void refresh();});
  const watchSubscription=subscribeWatchWorkout((event:WatchEvent)=>{if(event.type==='snapshot'&&event.snapshot.state==='completed'&&hasRequested.current){setTimeout(()=>void refresh(),5000);setTimeout(()=>void refresh(),15000)}});
  return()=>{mounted.current=false;subscription.remove();watchSubscription();};
 },[available,refresh]);
 const connect=()=>Alert.alert('Read Watch workouts','Allow Soulanova to read completed workouts from Apple Health for this on-device history. Nothing is uploaded or added to daily totals.',[
  {text:'Cancel',style:'cancel'},{text:'Choose access',onPress:()=>{void (async()=>{
   if(reading.current)return;reading.current=true;setBusy(true);
   try{
    const completed=await Health.requestAuthorization({toRead:[Health.WorkoutType.workout],toShare:[]});
    if(!completed)throw Error('Request not completed');
    if(!mounted.current)return;
    hasRequested.current=true;setRequested(true);
    try{await AsyncStorage.setItem(accessKey,'true');}catch{/* This visit remains readable. */}
    reading.current=false;await refresh();
   }catch{if(mounted.current)setMessage('Workout access request did not complete. Your Soulanova saved sessions are unchanged.');}
   finally{reading.current=false;if(mounted.current)setBusy(false);}
  })();}},
 ]);
 return <View style={styles.card}>
  <Text style={styles.title}>Apple Health · Watch walks</Text>
  <Text style={styles.note}>Device health history, separate from member-saved Soulanova sessions. Daily steps, calories and distance are never added again.</Text>
  <Text style={styles.note}>{available?message:'Watch workout history is unavailable on this device.'}</Text>
  {entries.map(entry=><Text key={entry.id} style={styles.entry}>{new Date(entry.date).toLocaleString()} · {Math.round(entry.seconds/60)} min · {entry.miles===null?'Distance unavailable':entry.miles.toFixed(2)+' mi'} · {entry.calories===null?'Calories unavailable':Math.round(entry.calories)+' kcal'}{'\n'}{entry.source}</Text>)}
  <TouchableOpacity accessibilityRole="button" disabled={!available||busy} onPress={requested?()=>void refresh():connect} style={styles.button}><Text style={styles.buttonText}>{busy?'Reading…':requested?'Refresh Watch workouts':'Connect Watch workout history'}</Text></TouchableOpacity>
  {requested&&<TouchableOpacity accessibilityRole="button" disabled={busy||!available} onPress={connect} style={styles.button}><Text style={styles.buttonText}>Choose Workouts read access</Text></TouchableOpacity>}
 </View>;
}
const styles=StyleSheet.create({card:{backgroundColor:'white',borderRadius:22,padding:17,marginTop:16},title:{color:'#173238',fontSize:19,fontWeight:'800'},note:{color:'#6A8079',fontSize:12,lineHeight:19,marginTop:8},entry:{color:'#173238',fontSize:13,lineHeight:20,marginTop:14},button:{minHeight:44,justifyContent:'center',paddingVertical:12},buttonText:{color:'#086B63',fontWeight:'700'}});
