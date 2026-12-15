import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {PanResponder,Pressable,ScrollView,Text,View} from 'react-native';
import Svg,{Defs,G,Image as Material,LinearGradient,Path,Pattern,Rect,Stop} from 'react-native-svg';
import {Ionicons} from '@expo/vector-icons';
import {colors} from '../../design/tokens';
import {HoleMapActions} from '../satellite/HoleMapActions';
import {fitMap,type MapInput,type Surface} from './geometry';

const materials={
  surround:require('../../assets/golfMaterials/surround.png'),fairway:require('../../assets/golfMaterials/fairway.png'),
  green:require('../../assets/golfMaterials/green.png'),sand:require('../../assets/golfMaterials/sand.png'),water:require('../../assets/golfMaterials/water.png'),
};
const paint:Record<Surface,{base:string;edge:string;material?:string}>={
 boundary:{base:'none',edge:'#C4D1B1'},rough:{base:'#465B35',edge:'#546C3D',material:'surround'},
 fairway:{base:'#7D995B',edge:'#334A29',material:'fairway'},green:{base:'#8FB372',edge:'#3F603D',material:'green'},
 bunker:{base:'#D9D1B5',edge:'#7E785C',material:'sand'},water:{base:'#365E66',edge:'#263F43',material:'water'},
 tee:{base:'#85A56A',edge:'#405B35',material:'green'},path:{base:'none',edge:'#C9C5AA'},
};
export type MapFacts=Readonly<{par?:number;scorecardYards?:number;source:'verified-selected-hole'|'offline-design-fixture'}>;
export type PremiumMapProps=Readonly<{
 input:MapInput;courseName:string;hole:number;holes:readonly number[];width:number;height:number;facts?:MapFacts;
 onHole:(n:number)=>void;onBack:()=>void;backLabel?:string;teeName?:string;onBag?:()=>void;onOptions?:()=>void;onTools?:()=>void;
}>;
class MapDrag {
 private current:readonly[number,number]=[0,0];private start:readonly[number,number]=[0,0];
 begin(){this.start=this.current;}
 move(x:number,y:number,clamp:(x:number,y:number)=>readonly[number,number]){this.current=clamp(this.start[0]+x,this.start[1]+y);return this.current;}
 reset(){this.current=[0,0];}
}
function Control({name,label,onPress,disabled=false,dark=false}:{name:React.ComponentProps<typeof Ionicons>['name'];label:string;onPress:()=>void;disabled?:boolean;dark?:boolean}){
 return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled}} disabled={disabled} onPress={onPress}
  style={({pressed})=>({width:44,height:44,borderRadius:15,alignItems:'center',justifyContent:'center',backgroundColor:dark?'#122C25E8':pressed?'#DFE8DF':'#FFFFFFF5',opacity:disabled ? 0.35 : 1})}>
  <Ionicons name={name} size={21} color={dark?'#F4F6EF':'#183C31'}/>
 </Pressable>;
}
// Shared actual app renderer. Only explicit offline areas can be filled under the current source contract.
export function SoulGolfCourseMap({input,courseName,hole,holes,width,height,facts,onHole,onBack,backLabel='Back to nearby course results',teeName,onBag,onOptions,onTools}:PremiumMapProps){
 const [northUp,setNorthUp]=useState(false),[zoom,setZoom]=useState(1),[details,setDetails]=useState(false),[pan,setPan]=useState<readonly[number,number]>([0,0]);
 const [drag]=useState(()=>new MapDrag());const holeScroll=useRef<React.ComponentRef<typeof ScrollView>|null>(null);
 const demo=input.source==='offline-design-fixture',compact=height<520;
 const scene=useMemo(()=>fitMap(input,width,height,northUp,{top:compact?112:124,right:64,bottom:compact?172:188,left:64}),[input,width,height,northUp,compact]);
 const paths=useMemo(()=>scene.features.map(f=>({...f,d:f.points.map((p,i)=>(i?'L':'M')+p[0].toFixed(3)+' '+p[1].toFixed(3)).join(' ')})),[scene]);
 const index=holes.indexOf(hole),offset=Math.max(0,index*48-width/2+28);
 const centerHole=useCallback(()=>holeScroll.current?.scrollTo({x:offset,y:0,animated:true}),[offset]);useEffect(centerHole,[centerHole]);
 const clamp=useCallback((x:number,y:number):readonly[number,number]=>[Math.max(-width*(zoom-1)/2,Math.min(width*(zoom-1)/2,x)),Math.max(-height*(zoom-1)/2,Math.min(height*(zoom-1)/2,y))],[width,height,zoom]);
 const gesture=useMemo(()=>PanResponder.create({onStartShouldSetPanResponder:()=>false,onMoveShouldSetPanResponder:(_,g)=>zoom>1&&Math.abs(g.dx)+Math.abs(g.dy)>5,onPanResponderGrant:()=>drag.begin(),onPanResponderMove:(_,g)=>setPan(drag.move(g.dx,g.dy,clamp)),onPanResponderTerminationRequest:()=>true}),[zoom,clamp,drag]);
 const fit=()=>{setZoom(1);drag.reset();setPan([0,0]);};const choose=(n:number)=>{fit();onHole(n);};
 const permitted=facts&&(demo?facts.source==='offline-design-fixture':facts.source==='verified-selected-hole')?facts:undefined;
 const par=typeof permitted?.par==='number'&&Number.isInteger(permitted.par)&&permitted.par>0&&permitted.par<=9?permitted.par:undefined;
 const yardage=typeof permitted?.scorecardYards==='number'&&Number.isFinite(permitted.scorecardYards)&&permitted.scorecardYards>0&&permitted.scorecardYards<=1500?permitted.scorecardYards:undefined;
 return <View testID="premium-course-map" style={{width,height,backgroundColor:demo?'#435636':'#CBD4C8',borderRadius:16,overflow:'hidden'}}>
  <View testID="premium-map-viewport" {...gesture.panHandlers} style={{position:'absolute',inset:0}}>
   <Svg width={width} height={height} viewBox={'0 0 '+width+' '+height} accessibilityLabel={'Hole '+hole+'. '+(demo?'Fictional offline course; not live GPS.':'STRACKA source outlines; not aerial photography or measured targets.')}>
    <Defs>
     {Object.entries(materials).map(([id,asset])=><Pattern key={id} id={'surface-'+id} width={192} height={192} patternUnits="userSpaceOnUse"><Material href={asset} x={0} y={0} width={192} height={192} preserveAspectRatio="none"/></Pattern>)}
     <LinearGradient id="ambient" x1="0%" y1="0%" x2="100%" y2="100%"><Stop offset="0%" stopColor="#D8E2B4" stopOpacity={.12}/><Stop offset="45%" stopColor="#A5C18F" stopOpacity={0}/><Stop offset="100%" stopColor="#09271C" stopOpacity={.24}/></LinearGradient>
     <LinearGradient id="water-sheen" x1="0%" y1="0%" x2="85%" y2="100%"><Stop offset="0%" stopColor="#B3D4CE" stopOpacity={.25}/><Stop offset="75%" stopColor="#1A424C" stopOpacity={.04}/></LinearGradient>
    </Defs>
    <Rect width={width} height={height} fill={demo?'url(#surface-surround)':'#CBD4C8'}/>
    <G transform={'translate('+(width/2+pan[0])+' '+(height/2+pan[1])+') scale('+zoom+') translate('+(-width/2)+' '+(-height/2)+')'}>
     {paths.map(f=>{const p=paint[f.kind];return <G key={f.id}>
      {f.fillAllowed&&<Path d={f.d} transform="translate(0 1.3)" fill="#10291C" opacity={.28} stroke="#173620" strokeWidth={3.5}/>}
      <Path d={f.d} fill={f.fillAllowed?p.base:'none'} stroke={p.edge} strokeWidth={f.fillAllowed?1.1:f.kind==='boundary'?1.2:2.4} strokeDasharray={f.kind==='boundary'?'3 6':undefined} opacity={f.kind==='boundary' ? 0.58 : 1} strokeLinejoin="round" strokeLinecap="round"/>
      {f.fillAllowed&&p.material&&<Path d={f.d} fill={'url(#surface-'+p.material+')'}/>}
      {f.fillAllowed&&f.kind==='water'&&<Path d={f.d} fill="url(#water-sheen)"/>}
      {f.fillAllowed&&<Path d={f.d} fill="none" stroke={f.kind==='bunker'?'#EFE6CD':'#AEC697'} strokeOpacity={.25} strokeWidth={.6}/>}
     </G>;})}
    </G>
    {demo&&<Rect width={width} height={height} fill="url(#ambient)"/>}
   </Svg>
  </View>
  <View style={{position:'absolute',top:12,left:12,right:12,flexDirection:'row',alignItems:'center',gap:10}}>
   <Control name="chevron-back" label={backLabel} onPress={onBack} dark/>
   <View style={{flex:1,minWidth:0,backgroundColor:'#122C25EB',borderRadius:15,paddingHorizontal:12,paddingVertical:9}}>
    {!compact&&<Text style={{fontSize:9,lineHeight:13,letterSpacing:1.7,fontWeight:'700',color:'#B8CCB5'}}>SOULGOLF</Text>}
    <Text accessibilityRole="header" numberOfLines={2} style={{fontSize:15,lineHeight:20,fontWeight:'600',color:'#FFFFFF'}}>{courseName}</Text>
   </View>
   {compact&&onOptions?<Control name="options-outline" label="Choose course and tee" onPress={onOptions} dark/>:onBag&&<Control name="golf-outline" label="My Golf Bag" onPress={onBag} dark/>}
  </View>
  <View style={{position:'absolute',top:compact?74:90,left:14,backgroundColor:'#122C25E8',borderRadius:12,paddingHorizontal:10,paddingVertical:6}}><Text style={{fontSize:9,lineHeight:13,letterSpacing:.6,fontWeight:'700',color:demo?'#E8CB8A':'#E6EEE3'}}>{demo?'DEMO · FICTIONAL COURSE':'STRACKA · SOURCE OUTLINES'}</Text></View>
  <View style={{position:'absolute',top:compact?116:126,left:12,gap:7}}>
   {!compact&&<Pressable accessibilityRole="button" accessibilityLabel={northUp?'Fit hole orientation':'Show schematic north up'} onPress={()=>{setNorthUp(v=>!v);fit();}} style={{width:44,height:52,borderRadius:15,backgroundColor:'#FFFFFFF5',alignItems:'center',justifyContent:'center'}}><Text style={{fontSize:10,fontWeight:'700',color:'#183C31'}}>N</Text><View style={{transform:[{rotate:scene.northRotation+'deg'}]}}><Ionicons name="navigate" size={17} color={colors.teal}/></View></Pressable>}
   <Control name="add" label="Zoom in" onPress={()=>setZoom(v=>Math.min(3,v+.5))} disabled={zoom>=3}/>
   <Control name="remove" label="Zoom out" onPress={()=>{setZoom(v=>Math.max(1,v-.5));drag.reset();setPan([0,0]);}} disabled={zoom<=1}/>
   <Control name="scan-outline" label="Fit entire hole" onPress={fit}/>
  </View>
  <View style={{position:'absolute',top:compact?116:126,right:12}}>
   <HoleMapActions actions={[
    {label:'Previous hole',glyph:'‹',disabled:index<=0,onPress:()=>choose(holes[index-1])},
    {label:'Next hole',glyph:'›',disabled:index<0||index>=holes.length-1,onPress:()=>choose(holes[index+1])},
   ]}/>
  </View>
  {!scene.features.length&&<View style={{position:'absolute',left:28,right:74,top:height*.4,backgroundColor:'#FFFFFFED',borderRadius:18,padding:18,gap:6}}><Text style={{fontSize:20,fontWeight:'600',color:colors.ink}}>Map unavailable</Text><Text style={{fontSize:13,lineHeight:20,color:colors.muted}}>No verified geometry is available for this hole.</Text></View>}
  <View style={{position:'absolute',bottom:0,left:0,right:0,backgroundColor:'#FFFFFFF5',borderTopLeftRadius:24,borderTopRightRadius:24,paddingHorizontal:14,paddingTop:12,paddingBottom:8,shadowColor:'#071E15',shadowOpacity:.18,shadowRadius:18,shadowOffset:{width:0,height:-3}}}>
   <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
    <View style={{minWidth:49}}><Text style={{fontSize:10,lineHeight:14,letterSpacing:1.3,color:colors.muted}}>HOLE</Text><Text style={{fontSize:37,lineHeight:42,fontWeight:'500',fontVariant:['tabular-nums'],color:'#133D31'}}>{String(hole).padStart(2,'0')}</Text></View>
    <View style={{flex:1,minWidth:0}}><Text style={{fontSize:9,lineHeight:13,letterSpacing:1,fontWeight:'700',color:colors.muted}}>{yardage!==undefined?(demo?'DEMO SCORECARD · YARDS':'SCORECARD · YARDS'):'GPS DISTANCE'}</Text><Text style={{fontSize:compact?34:46,lineHeight:compact?40:50,fontWeight:'500',fontVariant:['tabular-nums'],color:'#123B2E'}}>{yardage??'—'}</Text></View>
    <View style={{alignItems:'flex-end',gap:2}}><Text style={{fontSize:12,lineHeight:18,fontWeight:'600',color:'#183C31'}}>PAR {par??'—'}</Text>{teeName&&(compact?<Text style={{fontSize:10,color:colors.teal}}>{teeName}</Text>:<Pressable accessibilityRole="button" accessibilityLabel="Choose course and tee" onPress={onOptions} disabled={!onOptions} style={{minHeight:44,justifyContent:'center'}}><Text style={{fontSize:11,color:colors.teal}}>{teeName}⌄</Text></Pressable>)}</View>
   </View>
   <View style={{flexDirection:'row',alignItems:'center',gap:4}}>
    <ScrollView ref={holeScroll} horizontal showsHorizontalScrollIndicator={false} contentOffset={{x:offset,y:0}} onContentSizeChange={centerHole} accessibilityLabel="Select a hole" style={{flex:1}} contentContainerStyle={{gap:4}}>{holes.map(n=><Pressable key={n} accessibilityRole="button" accessibilityLabel={'Hole '+n} accessibilityState={{selected:n===hole}} onPress={()=>choose(n)} style={{minWidth:44,minHeight:44,borderRadius:13,alignItems:'center',justifyContent:'center',backgroundColor:n===hole?'#1D5846':'transparent'}}><Text style={{fontSize:13,fontWeight:n===hole?'700':'500',color:n===hole?'#FFFFFF':colors.muted}}>{n}</Text></Pressable>)}</ScrollView>
   </View>
   <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
    <Pressable accessibilityRole="button" accessibilityLabel="About this course map" onPress={()=>setDetails(v=>!v)} style={{minHeight:44,flex:1,justifyContent:'center'}}><Text style={{fontSize:10,lineHeight:15,color:colors.muted}}>{demo?'Fictional layout · not phone GPS':'No verified live distances'}</Text></Pressable>
    {onTools&&<Pressable accessibilityRole="button" accessibilityLabel="Measure and caddie tools" onPress={onTools} style={{minHeight:44,paddingHorizontal:8,justifyContent:'center'}}><Text style={{fontSize:11,fontWeight:'600',color:colors.teal}}>Round tools</Text></Pressable>}
   </View>
  </View>
  {details&&<View style={{position:'absolute',top:70,left:12,right:12,bottom:12,backgroundColor:'#FFFFFFFC',borderRadius:20,padding:20,gap:12}}><Text style={{fontSize:20,fontWeight:'600',color:colors.ink}}>About this map</Text><Text style={{fontSize:14,lineHeight:23,color:colors.muted}}>{demo?'This is the existing fictional demonstration course, rendered with original decorative surface materials. It is not Otterkill, Stony Ford, aerial imagery or live GPS.':'Available STRACKA source chains. Current permissions allow outlines only. Filled land areas, aerial imagery and measured green targets are not established by this data contract.'} Orientation is schematic. Missing features and distances are not invented.</Text><Control name="compass-outline" label="Toggle schematic north up" onPress={()=>{setNorthUp(v=>!v);fit();}}/><Control name="close" label="Close map information" onPress={()=>setDetails(false)}/></View>}
 </View>;
}
