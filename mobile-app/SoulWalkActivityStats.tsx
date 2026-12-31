import React, {useRef, useState} from 'react';
import {Platform, StyleSheet, Text, TextInput, TouchableOpacity, UIManager, View} from 'react-native';
import MapView, {Marker, Polyline, type LatLng} from 'react-native-maps';
import {PREMIUM} from './PremiumUI';
import {type MileSplit, type RouteCoordinate} from './soulwalkActivityMetrics';

export type WorkoutDetails = {
  version: 1;
  route: RouteCoordinate[][];
  splits: MileSplit[];
  elevationGainMeters: number | null;
  averageBpm: number | null;
  peakBpm: number | null;
  zoneSeconds: number[];
  zoneMaxBpm: number | null;
};

const fitPadding = {top: 32, right: 34, bottom: 36, left: 34};
const duration = (seconds: number) => {
  const value = Math.round(seconds);
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
};

function RouteMap({route}: {route: RouteCoordinate[][]}) {
  const map = useRef<MapView>(null);
  const points = route.flat();
  const first = points[0];
  const last = points.at(-1);
  if (!first) return null;
  const available = (Platform.OS==='ios'||Platform.OS==='android')
    && (UIManager.hasViewManagerConfig('AIRMap')||UIManager.hasViewManagerConfig('RNMapsMapView'));
  if (!available) return <Text style={styles.caption}>Route recorded. The map needs the native map view.</Text>;
  function fit(coordinates: LatLng[]) {
    if (coordinates.length > 1) map.current?.fitToCoordinates(coordinates, {edgePadding: fitPadding, animated: true});
    else if (coordinates[0]) map.current?.animateToRegion({...coordinates[0], latitudeDelta: 0.008, longitudeDelta: 0.008});
  }
  return <View style={styles.mapWrap}>
    <MapView ref={map} accessibilityLabel="Workout route map" style={styles.map}
      initialRegion={{...first, latitudeDelta: 0.008, longitudeDelta: 0.008}}
      onMapReady={()=>fit(points)}>
      {route.map((leg,index)=>leg.length>1&&<Polyline key={index} coordinates={leg} strokeColor="#00796C" strokeWidth={5} />)}
      <Marker coordinate={first} title="Start" pinColor="#097669" />
      {last&&points.length>1&&<Marker coordinate={last} title="Latest point" pinColor="#A66D19" />}
    </MapView>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Fit workout route" style={styles.fit} onPress={()=>fit(points)}><Text style={styles.fitText}>Fit route</Text></TouchableOpacity>
  </View>;
}

export default function SoulWalkActivityStats({details,liveBpm,vo2Max,healthSource,outdoors,maxBpm,onMaxBpmChange}: {
  details: WorkoutDetails;
  liveBpm?: number | null;
  vo2Max?: {value:number;at:number} | null;
  healthSource?: string;
  outdoors: boolean;
  maxBpm?: string;
  onMaxBpmChange?: (value: string)=>void;
}) {
  const [showPreferences,setShowPreferences]=useState(false);
  const totalSeconds=details.zoneSeconds.reduce((sum,seconds)=>sum+seconds,0);
  return <View style={styles.section}>
    {outdoors&&<>
      <Text style={styles.heading}>Route</Text>
      {details.route.length?<RouteMap route={details.route}/>:<Text style={styles.caption}>Your route appears when GPS has a usable signal.</Text>}
    </>}
    <View style={styles.row}>
      <View style={styles.metric}><Text style={styles.caption}>{liveBpm!=null?'Heart rate':'Avg heart rate'}</Text><Text style={styles.number}>{(liveBpm??details.averageBpm)==null?'—':`${Math.round((liveBpm??details.averageBpm)!)} bpm`}</Text></View>
      {outdoors&&<View style={styles.metric}><Text style={styles.caption}>Elevation gain</Text><Text style={styles.number}>{details.elevationGainMeters==null?'—':`${Math.round(details.elevationGainMeters*3.28084)} ft`}</Text></View>}
    </View>
    <Text style={styles.heading}>Mile splits</Text>
    {details.splits.length?details.splits.map((split,index)=><View key={index} style={styles.split}>
      <Text style={styles.body}>{split.miles===1?`Mile ${index+1}`:`Final ${split.miles.toFixed(2)} mi`}</Text><Text style={styles.splitTime}>{duration(split.seconds)}</Text>
    </View>):<Text style={styles.caption}>Splits appear once a mile is recorded by GPS or Apple Watch.</Text>}
    {healthSource&&<View style={styles.metric}>
      <Text style={styles.caption}>VO₂ max · {healthSource}</Text>
      <Text style={styles.number}>{vo2Max?`${vo2Max.value.toFixed(1)} mL/kg/min`:'—'}</Text>
      <Text style={styles.caption}>{vo2Max?`Recorded ${new Date(vo2Max.at).toLocaleDateString()}`:'A reading appears when your health app has one.'}</Text>
    </View>}
    <Text style={styles.heading}>Heart rate zones</Text>
    {details.zoneMaxBpm!==null&&totalSeconds>0?details.zoneSeconds.map((seconds,index)=><View key={index} style={styles.zoneRow}>
      <Text style={styles.body}>Zone {index+1}</Text>
      <View style={styles.track}><View style={[styles.fill,{width:`${seconds/totalSeconds*100}%`}]}/></View>
      <Text style={styles.splitTime}>{duration(seconds)}</Text>
    </View>):<Text style={styles.caption}>{details.zoneMaxBpm===null?'Set your maximum heart rate to see time in each zone.':'Waiting for enough heart rate readings.'}</Text>}
    {onMaxBpmChange&&<>
      <TouchableOpacity accessibilityRole="button" accessibilityState={{expanded:showPreferences}} onPress={()=>setShowPreferences(!showPreferences)}>
        <Text style={styles.fitText}>{showPreferences?'Hide zone settings':'Zone settings'}</Text>
      </TouchableOpacity>
      {showPreferences&&<>
        <TextInput accessibilityLabel="Maximum heart rate in beats per minute" placeholder="Maximum heart rate (bpm)" value={maxBpm} keyboardType="number-pad"
          onChangeText={value=>onMaxBpmChange(value.replace(/\D/g,'').slice(0,3))} style={styles.input}/>
        <Text style={styles.caption}>Zones use the maximum you enter. The boundaries are 60%, 70%, 80% and 90% of that value.</Text>
      </>}
    </>}
  </View>;
}

const styles=StyleSheet.create({
  section:{gap:10,marginVertical:18},heading:{color:PREMIUM.ink,fontSize:18,fontWeight:'800',marginTop:6},
  body:{color:PREMIUM.ink,fontSize:15},caption:{color:PREMIUM.muted,fontSize:13,lineHeight:18},
  mapWrap:{height:220,overflow:'hidden',borderRadius:14,backgroundColor:PREMIUM.line},map:StyleSheet.absoluteFill,
  fit:{position:'absolute',right:9,bottom:9,borderRadius:8,backgroundColor:PREMIUM.paper,padding:10},
  fitText:{color:PREMIUM.emerald,fontWeight:'800',fontSize:15,paddingVertical:5},row:{flexDirection:'row',flexWrap:'wrap',gap:8},
  metric:{flexGrow:1,borderRadius:12,backgroundColor:'#EDF5EF',padding:12},number:{color:PREMIUM.ink,fontSize:20,fontWeight:'800',marginTop:4},
  split:{flexDirection:'row',justifyContent:'space-between',borderBottomWidth:1,borderColor:PREMIUM.line,paddingVertical:8},
  splitTime:{color:PREMIUM.ink,fontSize:15,fontWeight:'700',fontVariant:['tabular-nums']},
  zoneRow:{flexDirection:'row',alignItems:'center',gap:8},track:{flex:1,height:7,borderRadius:8,backgroundColor:PREMIUM.line,overflow:'hidden'},
  fill:{backgroundColor:PREMIUM.emerald,height:7},input:{borderColor:PREMIUM.line,borderWidth:1,borderRadius:10,color:PREMIUM.ink,padding:12},
});
