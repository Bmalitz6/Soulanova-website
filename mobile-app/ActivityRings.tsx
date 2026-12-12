import React from 'react';
import {StyleSheet,Text,View} from 'react-native';
import Svg,{Circle} from 'react-native-svg';
import type {ActivitySnapshot} from './dashboardActivity';
import type {ActivityGoals} from './activityRingPresentation';
const COLORS={pink:'#E94F78',green:'#4E9A67',blue:'#4D88C5',dark:'#173238'};
function formatDate(value:Date){return value.toLocaleDateString('en-US',{month:'short',day:'numeric'});}
function MetricRing({label,value,goal,unit,color,radius,strokeWidth}:{label:string;value:number|null;goal:number;unit:string;color:string;radius:number;strokeWidth:number}){
  const center=110,circumference=2*Math.PI*radius;
  const progress=value===null||goal<=0?0:Math.max(0,Math.min(1,value/goal));
  return <Circle cx={center} cy={center} r={radius} fill="none" stroke={color} strokeWidth={strokeWidth}
    strokeLinecap="round" strokeDasharray={circumference+' '+circumference}
    strokeDashoffset={circumference*(1-progress)} transform={'rotate(-90 '+center+' '+center+')'}
    accessibilityLabel={label+': '+(value===null?'unavailable':Math.round(value)+' '+unit)+' of '+goal+' '+unit}/>;
}
export default function ActivityRings({snapshot,goals,dark=false,compact=false,dense=false}:{snapshot:ActivitySnapshot;goals:ActivityGoals;dark?:boolean;compact?:boolean;dense?:boolean}){
  const metrics=[
    {key:'movement' as const,label:'Movement',unit:'kcal',value:snapshot.activeCalories,goal:goals.movement,color:COLORS.pink},
    {key:'exercise' as const,label:'Exercise',unit:'min',value:snapshot.exerciseMinutes,goal:goals.exercise,color:COLORS.green},
    {key:'stand' as const,label:'Stand',unit:'hr',value:snapshot.standHours,goal:goals.stand,color:COLORS.blue},
  ];
  const size=dense?90:compact?112:132;
  return <View pointerEvents="none" style={[styles.ringLayout,compact&&styles.compactLayout,dense&&styles.denseLayout]}>
    <View style={[styles.ringGraphic,{width:size,height:size}]}>
      <Svg width={size} height={size} viewBox="0 0 220 220" accessibilityLabel="Movement, Exercise, and Stand activity rings">
        {[{radius:91,width:14},{radius:69,width:14},{radius:47,width:14}].map(ring=>
          <Circle key={'track-'+ring.radius} cx={110} cy={110} r={ring.radius} fill="none" stroke={dark?'rgba(255,255,255,0.20)':'#E6EBE5'} strokeWidth={ring.width}/>)}
        <MetricRing label="Movement" value={snapshot.activeCalories} goal={goals.movement} unit="kcal" color={COLORS.pink} radius={91} strokeWidth={14}/>
        <MetricRing label="Exercise" value={snapshot.exerciseMinutes} goal={goals.exercise} unit="minutes" color={COLORS.green} radius={69} strokeWidth={14}/>
        <MetricRing label="Stand" value={snapshot.standHours} goal={goals.stand} unit="hours" color={COLORS.blue} radius={47} strokeWidth={14}/>
      </Svg>
      <View pointerEvents="none" style={styles.ringCenter}><Text style={[styles.ringCenterLabel,dark&&styles.onPhoto]}>TODAY</Text><Text style={[styles.ringCenterDate,dark&&styles.onPhoto]}>{formatDate(new Date())}</Text></View>
    </View>
    <View style={styles.ringLegend}>
      {metrics.map(item=><View key={item.key} style={styles.ringMetric}>
        <View style={styles.ringMetricTitle}><View style={[styles.metricDot,{backgroundColor:item.color}]}/><Text style={[styles.ringMetricName,dark&&styles.onPhoto,compact&&styles.compactName,dense&&styles.denseName]}>{item.label}</Text></View>
        <Text style={[styles.ringMetricValue,dark&&styles.onPhoto,compact&&styles.compactValue,dense&&styles.denseValue]}>{item.value===null?'—':Math.round(item.value)}<Text style={[styles.ringMetricGoal,dark&&styles.onPhoto,compact&&styles.compactGoal,dense&&styles.denseGoal]}> / {item.goal} {item.unit}</Text></Text>
      </View>)}
    </View>
  </View>;
}

const styles=StyleSheet.create({
  ringLayout:{flexDirection:'row',alignItems:'center',gap:16},
  compactLayout:{gap:10},denseLayout:{gap:7},
  ringGraphic:{width:132,height:132,alignItems:'center',justifyContent:'center'},
  ringCenter:{position:'absolute',alignItems:'center',justifyContent:'center'},
  ringCenterLabel:{color:'#82938A',fontSize:7,fontWeight:'900',letterSpacing:1},
  ringCenterDate:{marginTop:3,color:COLORS.dark,fontSize:9,fontWeight:'700'},
  ringLegend:{flex:1,minWidth:0,gap:10},
  ringMetric:{gap:1},
  ringMetricTitle:{flexDirection:'row',alignItems:'center',gap:8},
  metricDot:{width:9,height:9,borderRadius:5},
  ringMetricName:{color:'#344E43',fontSize:13,fontWeight:'800'},
  ringMetricValue:{marginLeft:17,color:COLORS.dark,fontSize:16,fontWeight:'800'},
  ringMetricGoal:{color:'#72857A',fontSize:12,fontWeight:'500'},
  compactName:{fontSize:12},compactValue:{fontSize:14},compactGoal:{fontSize:10},
  denseName:{fontSize:10},denseValue:{fontSize:12},denseGoal:{fontSize:9},
  onPhoto:{color:'#F4F8F5'},
});
