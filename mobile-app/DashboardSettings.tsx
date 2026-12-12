import { premiumStyles } from './design/styles';
import React,{useState} from 'react';
import {Modal,SafeAreaView,ScrollView,StyleSheet,Switch,Text,TextInput,TouchableOpacity,View} from 'react-native';
import {HEALTH_CARDS,GOAL_LIMITS,defaultDashboardPreferences,moveDashboardCard,type DashboardPreferences,type DashboardGoalKey} from './dashboardPreferences';
import {safeGoal} from './dashboardActivity';

type Props={preferences:DashboardPreferences;goals:Partial<Record<DashboardGoalKey,number>>;nutritionSummaryVisible:boolean;onToggleNutritionSummary:()=>Promise<void>;onClose:()=>void;onSave:(next:DashboardPreferences)=>Promise<void>};
export default function DashboardSettings({preferences,goals,nutritionSummaryVisible,onToggleNutritionSummary,onClose,onSave}:Props){
 const [draft,setDraft]=useState(preferences);
 const [goalDraft,setGoalDraft]=useState(()=>Object.fromEntries(Object.entries(goals).map(([key,value])=>[key,value==null?'':String(value)])));
 const [resetGoals,setResetGoals]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const save=async()=>{
  const nextGoals:DashboardPreferences['goals']={};
  if(!resetGoals)for(const key of Object.keys(GOAL_LIMITS) as DashboardGoalKey[]){
   const raw=goalDraft[key]?.trim()??'';
   if(!raw)continue;
   const [min,max]=GOAL_LIMITS[key],value=safeGoal(raw,min,max);
   if(value===null){setMessage(`Enter a whole-number ${key} goal between ${min} and ${max}, or leave it blank.`);return;}
   nextGoals[key]=value;
  }
  setBusy(true);setMessage('');
  try{await onSave({...draft,goals:nextGoals});onClose();}catch{setMessage('Could not save preferences on this device. Keep this panel open and retry.');}finally{setBusy(false);}
 };
 return <Modal animationType="slide" onRequestClose={()=>{if(!busy)onClose();}}>
  <SafeAreaView style={styles.safe}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
   <View style={styles.row}><Text accessibilityRole="header" style={styles.title}>Dashboard Settings</Text><TouchableOpacity accessibilityRole="button" onPress={onClose} disabled={busy} style={styles.control}><Text style={styles.action}>Cancel</Text></TouchableOpacity></View>
   <Text style={styles.note}>Choose cards, units and optional goals. Preferences stay on this device for your member account. Hiding a card never deletes source records or changes permissions.</Text>
   <View style={styles.row}><Text style={styles.label}>Activity rings</Text><Switch accessibilityLabel="Show activity rings" value={draft.rings} disabled={busy} onValueChange={rings=>setDraft(previous=>({...previous,rings}))}/></View>
   <View style={styles.row}><View style={styles.flex}><Text style={styles.label}>Today&apos;s Nutrition card</Text><Text style={styles.note}>Uses this member&apos;s saved SoulFuel goal and today&apos;s diary entries.</Text></View><Switch accessibilityLabel="Show Today’s Nutrition card" value={nutritionSummaryVisible} disabled={busy} onValueChange={()=>void onToggleNutritionSummary().catch(()=>setMessage('Could not save this member’s nutrition-card preference.'))}/></View>
   <Text style={styles.heading}>Units</Text><View style={styles.unitRow}>{(['us','metric'] as const).map(units=><TouchableOpacity key={units} accessibilityRole="button" accessibilityState={{selected:draft.units===units}} disabled={busy} onPress={()=>setDraft(previous=>({...previous,units}))} style={[styles.unitButton,draft.units===units&&styles.unitSelected]}><Text style={[styles.action,draft.units===units&&styles.unitSelectedText]}>{units==='us'?'U.S. customary':'Metric'}</Text></TouchableOpacity>)}</View>
   <Text style={styles.heading}>Health cards</Text><Text style={styles.note}>Turn on a supported measurement to add it. Use arrows to change its position in the two-column grid. Missing readings stay unavailable.</Text>
   {draft.order.map((id,index)=>{
    const card=HEALTH_CARDS.find(item=>item.id===id)!;
    return <View key={id} style={styles.row}>
     <Text style={[styles.label,styles.flex]}>{card.label}</Text>
     <TouchableOpacity accessibilityRole="button" accessibilityLabel={'Move '+card.label+' up'} disabled={busy||index===0} style={styles.control} onPress={()=>setDraft(previous=>moveDashboardCard(previous,id,-1))}><Text style={[styles.action,index===0&&styles.disabled]}>↑</Text></TouchableOpacity>
     <TouchableOpacity accessibilityRole="button" accessibilityLabel={'Move '+card.label+' down'} disabled={busy||index===draft.order.length-1} style={styles.control} onPress={()=>setDraft(previous=>moveDashboardCard(previous,id,1))}><Text style={[styles.action,index===draft.order.length-1&&styles.disabled]}>↓</Text></TouchableOpacity>
     <Switch accessibilityLabel={'Show '+card.label} value={!draft.hidden.includes(id)} disabled={busy} onValueChange={visible=>setDraft(previous=>({...previous,hidden:visible?previous.hidden.filter(key=>key!==id):[...previous.hidden,id]}))}/>
    </View>;
   })}
   <Text style={styles.heading}>Optional daily goals</Text>
   {resetGoals?<Text style={styles.note}>Recommended dashboard defaults restored. Apple Health ring goals remain sourced from Health when available. Tap Save to apply.</Text>:(Object.keys(GOAL_LIMITS) as DashboardGoalKey[]).map(key=><View key={key} style={styles.row}><Text style={styles.label}>{({movement:'Active calories',exercise:'Exercise minutes',stand:'Stand hours',steps:'Steps',foodCalories:'Calories eaten',protein:'Protein · g',carbs:'Carbs · g',fat:'Fat · g'})[key]}</Text><TextInput accessibilityLabel={key+' goal'} placeholder="Optional" keyboardType="number-pad" value={goalDraft[key]??''} onChangeText={value=>setGoalDraft(previous=>({...previous,[key]:value}))} editable={!busy} style={styles.input} maxLength={6}/></View>)}
   <TouchableOpacity accessibilityRole="button" disabled={busy} style={styles.control} onPress={()=>{setDraft(defaultDashboardPreferences());setResetGoals(true);setMessage('');}}><Text style={styles.action}>Restore recommended defaults</Text></TouchableOpacity>
   {!!message&&<Text accessibilityRole="alert" style={styles.note}>{message}</Text>}
   <TouchableOpacity accessibilityRole="button" disabled={busy} style={styles.save} onPress={()=>void save()}><Text style={styles.saveText}>{busy?'Saving…':'Save Dashboard'}</Text></TouchableOpacity>
  </ScrollView></SafeAreaView>
 </Modal>;
}
const styles=StyleSheet.create(premiumStyles({
 safe:{flex:1,backgroundColor:'#F7F8F5'},content:{padding:20,gap:12},
 title:{flex:1,color:'#173238',fontSize:22,fontWeight:'800'},heading:{color:'#173238',fontSize:17,fontWeight:'800',marginTop:12},
 row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:6},flex:{flex:1},
 unitRow:{flexDirection:'row',gap:10},unitButton:{flex:1,minHeight:46,justifyContent:'center',alignItems:'center',borderWidth:1,borderColor:'#C6D7CA',borderRadius:12,backgroundColor:'#FFF'},unitSelected:{backgroundColor:'#086B63',borderColor:'#086B63'},unitSelectedText:{color:'#FFF'},
 label:{color:'#344E43',fontSize:13,fontWeight:'600'},note:{color:'#698077',fontSize:12,lineHeight:19},
 control:{minWidth:44,minHeight:44,justifyContent:'center',alignItems:'center'},action:{color:'#086B63',fontSize:16,fontWeight:'700'},disabled:{color:'#B4C3BA'},
 input:{width:92,borderWidth:1,borderColor:'#C6D7CA',borderRadius:10,padding:10,textAlign:'right',color:'#173238',backgroundColor:'white'},
 save:{padding:16,borderRadius:16,backgroundColor:'#086B63',alignItems:'center',marginVertical:12},saveText:{color:'white',fontWeight:'800'},
},{"title":"title","heading":"section","row":"surface","note":"caption","input":"input","save":"primary","saveText":"primaryText","unitButton":"tab","control":"tab"}));
