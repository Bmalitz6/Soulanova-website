import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Pressable,ScrollView,Text,View} from 'react-native';
import Svg,{Circle,Defs,G,Path,Pattern,Rect} from 'react-native-svg';
import {Ionicons} from '@expo/vector-icons';
import {colors,minimumTouch,radii,spacing,typography} from '../../design/tokens';
import {fitMap,type MapInput,type Surface} from './geometry';

const palette:Record<Surface,{fill:string;stroke:string;label:string}>={
  boundary:{fill:'none',stroke:'#718575',label:'Hole outline'},
  rough:{fill:'#91AA7A',stroke:'#708B5D',label:'Rough'},
  fairway:{fill:'#BED49B',stroke:'#6C8D5B',label:'Fairway'},
  green:{fill:'#79B48B',stroke:'#3C7954',label:'Green'},
  bunker:{fill:'#EAD9B5',stroke:'#AC926A',label:'Bunker'},
  water:{fill:'#8CBBC5',stroke:'#487D91',label:'Water'},
  tee:{fill:'#D9E5BD',stroke:'#6B8658',label:'Tee'},
  path:{fill:'none',stroke:'#9B998C',label:'Path'},
};
type Facts=Readonly<{par?:number;scorecardYards?:number;source:'verified-selected-hole'|'offline-design-fixture'}>;
export type PremiumMapProps=Readonly<{
  input:MapInput;courseName:string;hole:number;holes:readonly number[];
  width:number;height:number;facts?:Facts;onHole:(n:number)=>void;onBack:()=>void;
}>;
function IconButton({name,label,onPress,disabled=false}:{name:React.ComponentProps<typeof Ionicons>['name'];label:string;onPress:()=>void;disabled?:boolean}){
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} accessibilityState={{disabled}} onPress={onPress}
    style={({pressed})=>({width:minimumTouch,height:minimumTouch,alignItems:'center',justifyContent:'center',borderRadius:radii.pill,backgroundColor:pressed?colors.mist:colors.surface,opacity:disabled ? 0.35 : 1})}>
    <Ionicons name={name} size={20} color={colors.forest}/>
  </Pressable>;
}

// Normal customer presentation. No fetch, location, enrollment, storage or geometry mutation.
export function SoulGolfCourseMap({input,courseName,hole,holes,width,height,facts,onHole,onBack}:PremiumMapProps){
  const [northUp,setNorthUp]=useState(false),[zoom,setZoom]=useState(1),[details,setDetails]=useState(false);
  const scene=useMemo(()=>fitMap(input,width,height,northUp),[input,width,height,northUp]);
  const paths=useMemo(()=>scene.features.map(f=>({...f,d:f.points.map((point,i)=>(i?'L':'M')+point[0].toFixed(3)+' '+point[1].toFixed(3)).join(' ')})),[scene]);
  const availableFacts=facts&&(input.source==='offline-design-fixture'?facts.source==='offline-design-fixture':facts.source==='verified-selected-hole')?facts:undefined;
  const par=availableFacts?.par,scorecard=availableFacts?.scorecardYards;
  const holeScroll=useRef<React.ComponentRef<typeof ScrollView>|null>(null);
  const index=holes.indexOf(hole),types=[...new Set(scene.features.map(f=>f.kind))].filter(k=>k!=='boundary'&&k!=='path');
  const holeOffset=Math.max(0,index*50-width/2+34);
  const centerHole=useCallback(()=>holeScroll.current?.scrollTo({x:holeOffset,y:0,animated:true}),[holeOffset]);
  useEffect(centerHole,[centerHole]);
  const choose=(n:number)=>{setZoom(1);onHole(n);};
  return <View testID="premium-course-map" style={{backgroundColor:colors.canvas,borderRadius:radii.card,overflow:'hidden'}}>
    <View style={{padding:spacing.md,gap:spacing.sm}}>
      <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
        <IconButton name="chevron-back" label="Back to nearby course results" onPress={onBack}/>
        <View style={{flex:1,minWidth:0}}><Text style={{...typography.eyebrow,color:colors.teal}}>SOULGOLF</Text><Text accessibilityRole="header" style={{fontSize:17,lineHeight:23,fontWeight:'600',color:colors.ink}}>{courseName}</Text></View>
        <View accessibilityLabel={'Hole '+hole} style={{minWidth:56,minHeight:56,paddingVertical:6,paddingHorizontal:8,backgroundColor:colors.forest,borderRadius:16,alignItems:'center',justifyContent:'center'}}><Text style={{fontSize:9,lineHeight:13,letterSpacing:1,color:colors.onDark}}>HOLE</Text><Text style={{fontSize:24,lineHeight:27,fontWeight:'600',color:colors.onDark}}>{String(hole).padStart(2,'0')}</Text></View>
      </View>
      <ScrollView ref={holeScroll} horizontal showsHorizontalScrollIndicator={false} contentOffset={{x:holeOffset,y:0}} onContentSizeChange={centerHole} accessibilityLabel="Select a hole" contentContainerStyle={{gap:6}}>
        {holes.map(n=><Pressable key={n} accessibilityRole="button" accessibilityLabel={'Hole '+n} accessibilityState={{selected:n===hole}} onPress={()=>choose(n)} style={{minWidth:minimumTouch,minHeight:minimumTouch,borderRadius:radii.control,alignItems:'center',justifyContent:'center',backgroundColor:n===hole?colors.teal:colors.surface,borderWidth:1,borderColor:n===hole?colors.teal:colors.line}}><Text style={{fontSize:14,fontWeight:n===hole?'700':'500',color:n===hole?colors.onDark:colors.ink}}>{n}</Text></Pressable>)}
      </ScrollView>
    </View>
    <View testID="premium-map-viewport" style={{width,height,overflow:'hidden',backgroundColor:'#E8ECE2'}}>
      <Svg width={width} height={height} viewBox={'0 0 '+width+' '+height} accessibilityLabel={'Hole '+hole+' course diagram. '+(input.source==='offline-design-fixture'?'Original fictional design fixture.':'Available source traces; not aerial imagery or measured GPS navigation.')}>
        <Defs>
          <Pattern id="map-paper" width={12} height={12} patternUnits="userSpaceOnUse"><Circle cx={3} cy={3} r={.65} fill="#627B57" opacity={.075}/></Pattern>
          <Pattern id="fairway-mow" width={20} height={20} patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><Rect width={10} height={20} fill="#FFFFFF" opacity={.12}/></Pattern>
          <Pattern id="green-mow" width={9} height={9} patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><Rect width={4.5} height={9} fill="#FFFFFF" opacity={.10}/></Pattern>
          <Pattern id="sand-grain" width={7} height={7} patternUnits="userSpaceOnUse"><Circle cx={2} cy={2} r={.65} fill="#9B7A46" opacity={.14}/><Circle cx={5} cy={5} r={.4} fill="#FFFFFF" opacity={.5}/></Pattern>
        </Defs>
        <Rect width={width} height={height} fill="#E8ECE2"/><Rect width={width} height={height} fill="url(#map-paper)"/>
        <G transform={'translate('+width/2+' '+height/2+') scale('+zoom+') translate('+(-width/2)+' '+(-height/2)+')'}>
          {paths.map(f=>{const p=palette[f.kind],d=f.d;return <G key={f.id}><Path d={d} fill={f.fillAllowed?p.fill:'none'} stroke={p.stroke} strokeWidth={f.kind==='boundary'?1.3:f.fillAllowed?1.5:2.2} strokeDasharray={f.kind==='boundary'?'4 5':undefined} strokeLinejoin="round" strokeLinecap="round"/>{f.fillAllowed&&['fairway','green','bunker'].includes(f.kind)&&<Path d={d} fill={'url(#'+(f.kind==='fairway'?'fairway-mow':f.kind==='green'?'green-mow':'sand-grain')+')'}/>}</G>;})}
        </G>
      </Svg>
      {!scene.features.length&&<View style={{position:'absolute',top:height*.36,left:32,right:32,alignItems:'center',gap:12}}><Ionicons name="golf-outline" size={34} color={colors.muted}/><Text style={{...typography.section,color:colors.ink,textAlign:'center'}}>Map unavailable</Text><Text style={{...typography.body,color:colors.muted,textAlign:'center'}}>No verified course features are available for this hole.</Text></View>}
      <View style={{position:'absolute',top:12,right:12,alignItems:'center',gap:8}}>
        <Pressable accessibilityRole="button" accessibilityLabel={northUp?'Fit hole orientation':'Show schematic north up'} onPress={()=>{setNorthUp(v=>!v);setZoom(1);}} style={{width:44,height:54,borderRadius:22,backgroundColor:colors.surface,alignItems:'center',justifyContent:'center'}}><Text style={{fontSize:10,fontWeight:'700',color:colors.forest}}>N</Text><View style={{transform:[{rotate:scene.northRotation+'deg'}]}}><Ionicons name="navigate" size={18} color={colors.teal}/></View></Pressable>
        <IconButton name="add" label="Zoom in" disabled={zoom>=2.5} onPress={()=>setZoom(v=>Math.min(2.5,v+.25))}/>
        <IconButton name="remove" label="Zoom out" disabled={zoom<=1} onPress={()=>setZoom(v=>Math.max(1,v-.25))}/>
        <IconButton name="scan-outline" label="Fit entire hole" onPress={()=>setZoom(1)}/>
      </View>
      <View style={{position:'absolute',bottom:14,left:14,right:14,flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
        <View style={{paddingHorizontal:10,paddingVertical:6,borderRadius:radii.pill,backgroundColor:'#FFFFFFED'}}><Text style={{fontSize:10,lineHeight:15,color:colors.ink,fontWeight:'600'}}>{input.source==='offline-design-fixture'?'OFFLINE DESIGN FIXTURE':'COURSE DIAGRAM · OUTLINES'}</Text></View>
        <View style={{padding:6,borderRadius:radii.pill,backgroundColor:'#FFFFFFED'}}><Text style={{fontSize:10,color:colors.muted}}>{zoom.toFixed(2)}×</Text></View>
      </View>
    </View>
    <View style={{backgroundColor:colors.surface,padding:spacing.lg,gap:spacing.md}}>
      <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
        <IconButton name="chevron-back" label="Previous hole" disabled={index<=0} onPress={()=>choose(holes[index-1])}/>
        <View style={{flex:1,flexDirection:'row',justifyContent:'space-evenly',gap:12}}>
          <View><Text style={{...typography.eyebrow,color:colors.muted}}>PAR</Text><Text style={{fontSize:27,lineHeight:32,fontWeight:'500',color:colors.ink}}>{Number.isInteger(par)&&par!>0&&par!<=9?par:'—'}</Text></View>
          <View><Text style={{...typography.eyebrow,color:colors.muted}}>SCORECARD</Text><Text style={{fontSize:27,lineHeight:32,fontWeight:'500',color:colors.ink}}>{Number.isFinite(scorecard)&&scorecard!>0&&scorecard!<=1500?<>{scorecard}<Text style={{fontSize:13}}> yd</Text></>:'—'}</Text></View>
        </View>
        <IconButton name="chevron-forward" label="Next hole" disabled={index<0||index>=holes.length-1} onPress={()=>choose(holes[index+1])}/>
      </View>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:12}}>{types.map(k=><View key={k} style={{flexDirection:'row',alignItems:'center',gap:5}}><View style={{width:9,height:9,borderRadius:3,backgroundColor:palette[k].fill,borderWidth:1,borderColor:palette[k].stroke}}/><Text style={{fontSize:10,color:colors.muted}}>{palette[k].label}</Text></View>)}</View>
      <Pressable accessibilityRole="button" accessibilityLabel="About this course map" accessibilityState={{expanded:details}} onPress={()=>setDetails(v=>!v)} style={{minHeight:minimumTouch,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,borderTopWidth:1,borderTopColor:colors.line}}><Text style={{...typography.caption,color:colors.muted}}>No verified live distances</Text><Ionicons name={details?'chevron-up':'information-circle-outline'} size={19} color={colors.teal}/></Pressable>
      {details&&<Text style={{...typography.caption,color:colors.muted}}>{input.source==='offline-design-fixture'?'Original fictional course features for design review. Not a real course or GPS measurement.':'STRACKA Golf Intelligence · available source traces only. Not aerial photography, surveyed polygons or GPS targets. Filled areas and measured green distances are unavailable under the current source contract.'} Unavailable par or scorecard values are left blank.</Text>}
    </View>
  </View>;
}
