import React,{useEffect,useState} from 'react';
import {AppState,ImageBackground,StyleSheet,Text,TouchableOpacity,View} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ActivityRings from './ActivityRings';
import {useDashboardHealth} from './useDashboardHealth';
import {activityDateKey} from './dashboardActivity';
import {activityRingDescription,activityRingGoals,activityRingReadings} from './activityRingPresentation';
import {defaultDashboardPreferences,loadDashboardPreferences} from './dashboardPreferences';

export const HOME_HERO_PHOTO='https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?w=1100&q=85';
export default function HomeHero({userId,onOpenDashboard}:{userId:string|null;onOpenDashboard:()=>void}){
 const health=useDashboardHealth(userId,process.env.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID??null);
 const [preferences,setPreferences]=useState(defaultDashboardPreferences);
 useEffect(()=>{
  let active=true;
  if(userId)void loadDashboardPreferences(AsyncStorage,userId).then(next=>{if(active)setPreferences(next);}).catch(()=>{});
  return()=>{active=false;};
 },[userId]);
 const {available,requested,refresh}=health;
 useEffect(()=>{
  if(!available||!requested)return;
  // Reuse existing read-only queries. Never prompt or poll a backgrounded app.
  const timer=setInterval(()=>{if(AppState.currentState==='active')void refresh();},60_000);
  return()=>clearInterval(timer);
 },[available,requested,refresh]);
 const today=activityDateKey(new Date())??'';
 const summary=health.data.summaries.find(item=>activityDateKey(item.date)===today)??null;
 const goals=activityRingGoals(preferences.goals,summary),snapshot=activityRingReadings(today,health.data);
 return <TouchableOpacity accessibilityRole="button" accessibilityLabel={"Feel better. Live brighter. It's Good for Your Soul. Open My Dashboard. "+activityRingDescription(snapshot,goals)} accessibilityHint="Opens your full wellness Dashboard and health settings" activeOpacity={0.88} onPress={onOpenDashboard} style={styles.hero}>
  <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
   <ImageBackground source={{uri:HOME_HERO_PHOTO}} style={styles.image} imageStyle={styles.rounded}>
    <LinearGradient colors={['rgba(0,30,30,0.08)','rgba(0,35,32,0.50)','rgba(0,35,32,0.94)']} locations={[0,0.45,1]} style={styles.gradient}>
     <Text style={styles.eyebrow}>YOUR WELLNESS JOURNEY</Text>
     <Text style={styles.title}>Feel better.{'\n'}Live brighter.</Text>
     <Text style={styles.subtitle}>{"It's Good for Your Soul."}</Text>
     <ActivityRings snapshot={snapshot} goals={goals} dark/>
     <Text style={styles.source}>{health.loading?'Refreshing Apple Health…':health.requested?'Apple Health · today':'Apple Health · connect in Dashboard'} · Tap to explore</Text>
    </LinearGradient>
   </ImageBackground>
  </View>
 </TouchableOpacity>;
}
const styles=StyleSheet.create({
 hero:{marginBottom:30,borderRadius:24,overflow:'hidden',backgroundColor:'#086B63'},rounded:{borderRadius:24},
 image:{minHeight:350},gradient:{flex:1,justifyContent:'flex-end',padding:24,paddingTop:38},
 eyebrow:{color:'#D4ECE6',fontSize:11,fontWeight:'700',letterSpacing:2,marginBottom:12},
 title:{color:'#FFFFFF',fontSize:37,lineHeight:44,fontWeight:'800',marginBottom:10},
 subtitle:{color:'#FFFFFF',fontSize:15,lineHeight:22,fontWeight:'500',letterSpacing:0.2,alignSelf:'flex-start',backgroundColor:'rgba(0,35,32,0.62)',paddingHorizontal:8,paddingVertical:2,borderRadius:6,marginBottom:16},source:{color:'#D4ECE6',fontSize:10,lineHeight:16,marginTop:12},
});
