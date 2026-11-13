import React from 'react';
import {Text,TouchableOpacity,View} from 'react-native';
import type {WatchConnectionStatus} from './watchWorkoutSyncCore';
import {watchConnectionMessage,watchConnectionPhase} from './watchWorkoutSyncCore';

const teal='#086B63';
type Props={
 status:WatchConnectionStatus;
 updatedAt:number;
 retrying:boolean;
 issue?:string;
 onRetry:()=>void;
 onStartPhoneOnly?:()=>void;
};

export default function WatchConnectionPanel({status,updatedAt,retrying,issue,onRetry,onStartPhoneOnly}:Props){
 const phase=watchConnectionPhase(status,{retrying,updatedAt});
 const launchReady=status.supported&&status.paired&&status.appInstalled;
 const label=phase==='connected'?'Connected':phase==='connecting'?'Connecting':launchReady?'Ready to launch':'Unavailable';
 const message=issue??(phase==='connected'?'Apple Watch is ready for a synced workout.':launchReady?'Apple Health can launch SoulwalkWatch automatically. The iPhone controls unlock after HealthKit confirms the mirrored session.':phase==='connecting'?'Refreshing the Apple Watch connection. Keep SoulwalkWatch open on the Watch.':watchConnectionMessage(status));
 return <View accessibilityRole="summary" style={{backgroundColor:'#F1F7F6',borderColor:phase==='connected'?'#A8D2CC':'#D9E5E3',borderWidth:1,borderRadius:12,padding:12,gap:8}}>
  <Text accessibilityLiveRegion="polite" style={{color:'#173238',fontWeight:'700'}}>Apple Watch · {label}</Text>
  <Text style={{color:'#46605E',lineHeight:19}}>{message}</Text>
  {phase==='unavailable'&&<Text style={{color:'#617C72',fontSize:12,lineHeight:17}}>Session {status.activationState??(status.activated?'activated':'not activated')} · Paired {status.paired?'yes':'no'} · Watch app {status.appInstalled?'installed':'not installed'} · Reachable {status.reachable?'yes':'no'}</Text>}
  {phase!=='connected'&&<TouchableOpacity accessibilityRole="button" accessibilityLabel="Retry Watch Connection" disabled={retrying} onPress={onRetry} style={{alignSelf:'flex-start',backgroundColor:teal,borderRadius:8,paddingVertical:9,paddingHorizontal:14,opacity:retrying ? 0.65 : 1}}>
   <Text style={{color:'#FFFFFF',fontWeight:'700'}}>{retrying?'Checking connection…':'Retry Watch Connection'}</Text>
  </TouchableOpacity>}
  {(issue||!launchReady)&&onStartPhoneOnly&&<TouchableOpacity accessibilityRole="button" onPress={onStartPhoneOnly} style={{alignSelf:'flex-start',borderWidth:1,borderColor:teal,borderRadius:8,paddingVertical:9,paddingHorizontal:14}}>
   <Text style={{color:teal,fontWeight:'700'}}>Start on iPhone only</Text>
  </TouchableOpacity>}
 </View>
}
