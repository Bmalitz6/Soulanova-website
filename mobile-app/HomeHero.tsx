import React,{useEffect,useState} from 'react';
import {AppState,ImageBackground,Platform,StyleSheet,Text,TouchableOpacity,View} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ActivityRings from './ActivityRings';
import {useDashboardHealth} from './useDashboardHealth';
import {activityDateKey} from './dashboardActivity';
import {activityRingDescription,activityRingGoals,activityRingReadings} from './activityRingPresentation';
import {defaultDashboardPreferences,loadDashboardPreferences} from './dashboardPreferences';
import {TodaysNutritionSummary} from './soulfuel/TodaysNutritionSummary';
import {useMemberNutritionSummary} from './soulfuel/useMemberNutritionSummary';
import {SoulanovaTutorialButton} from './SoulanovaTutorial';

export const HOME_HERO_PHOTO='https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?w=1100&q=85';

export default function HomeHero({userId,onOpenDashboard,onOpenSoulFuel}:{userId:string|null;onOpenDashboard:()=>void;onOpenSoulFuel:()=>void}){
 const health=useDashboardHealth(userId,process.env.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID??null);
 const nutrition=useMemberNutritionSummary(userId);
 const [nutritionMessage,setNutritionMessage]=useState('');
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
 const android=Platform.OS==='android';
 const provider=android?'Health Connect':'Apple Health';
 const goals=activityRingGoals(preferences.goals,summary),snapshot=activityRingReadings(today,health.data,Platform.OS);
 const showRings=!android||preferences.rings;
 const source=health.loading?`Refreshing ${provider}…`
  :android&&!available?`${provider} · ${userId?'unavailable on this device':'sign in to connect'}`
  :`${provider} · ${health.requested?'today':'connect in Dashboard'}`;
 const calories=nutrition.totals?.calories??(nutrition.diaryReadAt?0:null);
 const protein=nutrition.totals?.protein??(nutrition.diaryReadAt?0:null);
 return <>
  <SoulanovaTutorialButton/>
  <View style={styles.hero}>
  <ImageBackground source={{uri:HOME_HERO_PHOTO}} style={styles.image} imageStyle={styles.rounded}>
   <LinearGradient colors={['rgba(0,30,30,0.08)','rgba(0,35,32,0.50)','rgba(0,35,32,0.94)']} locations={[0,0.45,1]} style={styles.gradient}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={"Feel better. Live brighter. It's Good for Your Soul. Open My Dashboard. "+(showRings?activityRingDescription(snapshot,goals):'')} accessibilityHint="Opens your full wellness Dashboard and health settings" activeOpacity={0.92} onPress={onOpenDashboard} style={styles.heroMain}>
     <Text style={styles.eyebrow}>YOUR WELLNESS JOURNEY</Text>
     <Text style={styles.title}>Feel better.{ '\n' }Live brighter.</Text>
     <Text style={styles.subtitle}>{"It's Good for Your Soul."}</Text>
     {showRings&&<><Text style={styles.source}>{source} · Tap to explore</Text>
     <ActivityRings snapshot={snapshot} goals={goals} dark compact dense/></>}
    </TouchableOpacity>
    {userId&&nutrition.ready&&<TodaysNutritionSummary
     embedded dark compact
     caloriesLogged={calories}
     calorieGoal={nutrition.goals?.calories??null}
     proteinLogged={protein}
     proteinGoal={nutrition.goals?.protein??null}
     selectedGoalLabel={nutrition.goalLabel}
     visible={nutrition.visible}
     message={nutritionMessage}
     onToggleVisibility={()=>{setNutritionMessage('');void nutrition.toggleVisibility().catch(()=>setNutritionMessage('Nutrition visibility could not be saved. Try again.'));}}
     onOpenSoulFuel={onOpenSoulFuel}
    />}
   </LinearGradient>
  </ImageBackground>
  </View>
 </>;
}

const styles=StyleSheet.create({
 hero:{marginBottom:22,borderRadius:24,overflow:'hidden',backgroundColor:'#086B63'},rounded:{borderRadius:24},
 image:{},gradient:{flex:1,justifyContent:'flex-end',paddingHorizontal:18,paddingBottom:11,paddingTop:12},heroMain:{alignSelf:'stretch'},
 eyebrow:{color:'#D4ECE6',fontSize:10,fontWeight:'700',letterSpacing:1.7,marginBottom:5},
 title:{color:'#FFFFFF',fontSize:27,lineHeight:31,fontWeight:'800',marginBottom:3},
 subtitle:{color:'#FFFFFF',fontSize:13,lineHeight:18,fontWeight:'500',letterSpacing:0.15,alignSelf:'flex-start',backgroundColor:'rgba(0,35,32,0.62)',paddingHorizontal:7,paddingVertical:1,borderRadius:6,marginBottom:4},
 source:{color:'#D4ECE6',fontSize:9,lineHeight:12,marginBottom:2},
});
