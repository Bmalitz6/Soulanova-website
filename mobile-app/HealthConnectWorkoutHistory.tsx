import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Platform,StyleSheet,Text,TouchableOpacity,View} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Health from '@appeeky/expo-healthkit';
import {HEALTH_CONNECT_EXERCISE_PERMISSION,healthConnectWorkoutAccessKey,uniqueImportedWorkouts,type ImportedWorkout} from './healthConnectWorkouts';

export default function HealthConnectWorkoutHistory({memberId}:{memberId:string|null}){
 const [items,setItems]=useState<ImportedWorkout[]>([]),[requested,setRequested]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('Imported workouts are shown separately and remain on this device.');
 const busyRef=useRef(false),activeMember=useRef<string|null>(memberId);
 const available=Boolean(memberId)&&(()=>{try{return Platform.OS==='android'&&Health.isAvailable();}catch{return false;}})();
 const refresh=useCallback(async()=>{
  if(!available||!memberId||activeMember.current!==memberId||busyRef.current)return;busyRef.current=true;setBusy(true);
  try{
   const to=new Date(),from=new Date(to);from.setDate(from.getDate()-90);
   const records=await Health.queryWorkouts({from,to,limit:100,ascending:false});
   const next=uniqueImportedWorkouts(records);
   if(activeMember.current!==memberId)return;
   setItems(next);setMessage(next.length?'Latest '+next.length+' imported workouts · last 90 days · device only.':'No workouts are currently available from Health Connect. Connect a compatible health app and sync it, then refresh.');
  }catch{if(activeMember.current===memberId)setMessage('Workout history is unavailable. Check Health Connect access and refresh after the source app syncs.');}
  finally{busyRef.current=false;setBusy(false);}
 },[available,memberId]);
 useEffect(()=>{
  activeMember.current=memberId;
  if(available&&memberId)void AsyncStorage.getItem(healthConnectWorkoutAccessKey(memberId)).then(value=>{if(activeMember.current!==memberId)return;if(value==='true'){setRequested(true);void refresh();}}).catch(()=>{});
 },[available,memberId,refresh]);
 const connect=async()=>{
  if(!available||!memberId||activeMember.current!==memberId||busyRef.current)return;busyRef.current=true;setBusy(true);
  try{
   const granted=await Health.requestPermissions([HEALTH_CONNECT_EXERCISE_PERMISSION]);
   if(!granted.includes(HEALTH_CONNECT_EXERCISE_PERMISSION)){setMessage('Workout read access was not granted. You can change it in Android Health Connect settings.');return;}
   if(activeMember.current!==memberId)return;
   setRequested(true);try{await AsyncStorage.setItem(healthConnectWorkoutAccessKey(memberId),'true');}catch{/* No health records are stored. */}
   busyRef.current=false;setBusy(false);await refresh();
  }catch{if(activeMember.current===memberId)setMessage('Health Connect workout permission could not be requested. Check Health Connect on this device.');}
  finally{busyRef.current=false;setBusy(false);}
 };
 if(Platform.OS!=='android'||!memberId)return null;
 return <View style={styles.card}>
  <Text style={styles.title}>Health Connect workouts</Text>
  <Text style={styles.note}>Health Connect workouts stay on this device. They contribute to the Workout time ring and appear separately from your saved Soulanova sessions. Source apps may sync later.</Text>
  <Text style={styles.note}>{available?message:'Health Connect is unavailable on this device.'}</Text>
  {items.map(item=><View key={item.uuid} style={styles.entry}>
   <Text style={styles.entryTitle}>{new Date(item.startDate).toLocaleDateString()} · {Math.max(1,Math.round(item.duration/60))} min</Text>
   <Text style={styles.note}>{item.sourceName||'Health Connect source'}{item.totalDistance!==undefined?' · '+Number(item.totalDistance.toFixed(0))+' '+(item.totalDistanceUnit||'m'):''}{item.totalEnergyBurned!==undefined?' · '+Math.round(item.totalEnergyBurned)+' '+(item.totalEnergyBurnedUnit||'kcal'):''}</Text>
  </View>)}
  <TouchableOpacity accessibilityRole="button" disabled={!available||busy} onPress={requested?()=>void refresh():()=>void connect()} style={styles.button}>
   <Text style={styles.buttonText}>{busy?'Checking…':requested?'Refresh imported workouts':'Choose workout access'}</Text>
  </TouchableOpacity>
 </View>;
}
const styles=StyleSheet.create({card:{backgroundColor:'#fff',borderRadius:22,padding:17,marginTop:16,borderWidth:1,borderColor:'#E8E4D9'},title:{color:'#173238',fontSize:19,fontWeight:'800'},note:{color:'#6A8079',fontSize:12,lineHeight:19,marginTop:7},entry:{paddingTop:12,marginTop:10,borderTopWidth:1,borderTopColor:'#E8E4D9'},entryTitle:{color:'#173238',fontSize:14,fontWeight:'700'},button:{minHeight:44,justifyContent:'center',paddingVertical:12},buttonText:{color:'#086B63',fontWeight:'700'}});
