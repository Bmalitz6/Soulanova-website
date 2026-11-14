import {MapModeControls} from './MapModeControls';
import {mapMeasurement} from '../domain/mapMeasurement';
import type {MeasurementMode} from '../domain/mapMeasurement';
import React,{useState,useMemo,useEffect,useRef} from 'react';
import type {OSMPreviewMeasurement} from '../../../osmWatchSnapshot';
import {MapControlRail} from './MapChrome';
import {displayedMap,unzoomMapTap} from '../../../otterkillViewport';
import {editorialFont} from './ui';
import {View,Text,Pressable,Image,ScrollView,StyleSheet,useWindowDimensions} from 'react-native';
import Svg,{Path,Circle,Line} from 'react-native-svg';
import {fixIssue,recommend,inUnit} from '../domain/golf';
import {MERCATOR_LIMIT} from '../domain/mapProjection';
import type {Course,Club,Fix,Unit} from '../domain/types';
import {holeFacts} from '../domain/holes';
import {imageFit,fittedTap,mapHeight,locationMessage,gpsReadout} from '../domain/otterkill/presentation';
import {boundaryRanges,select,toCoordinate,toScreen,yardage} from '../domain/otterkill/domain';
import type {Point,Shape} from '../domain/otterkill/domain';
import {holes} from '../data/otterkill/assets';
import {holeIndex as checkedIndex,adjacentHole} from '../domain/otterkill/navigation';
const path=(s:Shape)=>s.rings.map(r=>r.map((p,i)=>`${i?'L':'M'}${p[0]} ${p[1]}`).join(' ')+' Z').join(' ');
export type OtterkillExplorerProps={previewOnly?:boolean;onPreviewMeasurement?:(value:OSMPreviewMeasurement)=>void;course:Course;holeNumber:number;onHole:(n:number)=>void;fix:Fix|null;now:number;gpsActive:boolean;gpsError:string;onGPS:()=>void;clubs:Club[];unit:Unit;onUnit:()=>void;onBag:()=>void;teeIndex:number;onTee:()=>void;holeCount:9|18;mode?:MeasurementMode;onModeChange?:(mode:MeasurementMode)=>void;availableHeight?:number;scoreEntry:React.ReactNode;onScorecard:()=>void};
export function OtterkillExplorer(props:OtterkillExplorerProps){return <OtterkillExplorerView key={`${props.course.id}:${props.holeNumber}:${props.teeIndex}`} {...props}/>;}
function OtterkillExplorerView({previewOnly=false,onPreviewMeasurement,mode:controlledMode,onModeChange,course,holeNumber,onHole,fix,now,gpsActive,gpsError,onGPS,clubs,unit,onUnit,onBag,teeIndex,onTee,holeCount,availableHeight,scoreEntry,onScorecard}:OtterkillExplorerProps){
 const holeIndex=checkedIndex(holeNumber),selected=holes[holeIndex],data=selected.geometry,v=data.view,shapes=data.shapes as Shape[];
 const[localMode,setLocalMode]=useState<MeasurementMode>('live'),[placingStart,setPlacingStart]=useState(true),[virtualStart,setVirtualStart]=useState<Point|null>(null);
 const[mountedAt]=useState(Date.now),[observedAt,setObservedAt]=useState(0);
 const listener=useRef(onPreviewMeasurement);
 const last=useRef<OSMPreviewMeasurement>({hole:holeNumber,distanceMeters:null,observedAt:mountedAt,clear:false});
 useEffect(()=>{listener.current=onPreviewMeasurement;},[onPreviewMeasurement]);
 useEffect(()=>()=>{listener.current?.({...last.current,clear:true});},[]);
 const mode=previewOnly?'preview':controlledMode??localMode;
 const[zoom,setZoom]=useState(1),[pan,setPan]=useState({x:0,y:0}),[expanded,setExpanded]=useState(false);
 // Fit is explicit; source-coordinate targets survive viewport size changes.
 const imageKey=`${course.id}:${holeNumber}`,selectionKey=`${imageKey}:${teeIndex}`;
 const[loaded,setLoaded]=useState<{key:string;hole:number}|null>(null),[targetState,setTargetState]=useState<{key:string;point:Point;shape:Shape|null}|null>(null),[bounds,setBounds]=useState({width:0,height:0}),[details,setDetails]=useState(false);
 const imageHole=loaded?.key===imageKey?loaded.hole:null,point=targetState?.key===selectionKey?targetState.point:null,shape=targetState?.key===selectionKey?targetState.shape:null;
 const window=useWindowDimensions(),available=availableHeight||window.height-140,height=previewOnly?Math.max(280,Math.min(580,window.height*.54)):Math.max(180,Math.min(mapHeight(available),available-360)),mapWidth=Math.max(1,(bounds.width||window.width-28)-(previewOnly?0:64)),fit=imageFit(mapWidth,bounds.height||height,v),display=displayedMap(fit,zoom,pan);
 const usableFix=!previewOnly&&gpsActive&&!gpsError?fix:null;
 const gps={fix:usableFix,active:gpsActive,error:gpsError,start:onGPS};
 const facts=holeFacts(course,holeNumber,course.tees[teeIndex]?.name??'');
 const target=point?toCoordinate(point,v):null,virtual=virtualStart?toCoordinate(virtualStart,v):null;
 const measured=mapMeasurement(mode,virtual,gps.fix,target,now);
 const result=mode==='live'?(target?yardage(gps.fix,target,now):null):{yards:measured.meters===null?null:measured.meters/.9144,issue:measured.issue};
 const valid=!!result&&result.yards!==null;
 const observedDistance=valid?result!.yards!*.9144:null;
 useEffect(()=>{
  if(!previewOnly)return;
  const event={hole:holeNumber,distanceMeters:observedDistance,observedAt:observedAt||mountedAt,clear:false};
  last.current=event;listener.current?.(event);
 },[previewOnly,holeNumber,observedDistance,observedAt,mountedAt]);
 const edges=useMemo(()=>valid&&shape?(mode==='preview'&&virtualStart?boundaryRanges(toCoordinate(virtualStart,v),shape,v):mode==='live'&&usableFix?boundaryRanges(usableFix,shape,v):null):null,[valid,shape,mode,virtualStart,usableFix,v]);
 const club=valid?recommend(clubs,result!.yards!):null;
 const hasBag=recommend(clubs,100)!==null;
 const changeMode=(next:MeasurementMode)=>{if(next===mode)return;setLocalMode(next);setTargetState(null);setVirtualStart(null);setPlacingStart(true);onModeChange?.(next);};
 const player=mode==='preview'?virtualStart:gps.fix&&!fixIssue(gps.fix,now)&&Math.abs(gps.fix.latitude)<=MERCATOR_LIMIT?toScreen(gps.fix,v):null,playerVisible=player&&player.x>=0&&player.x<=v.width&&player.y>=0&&player.y<=v.height;
 const choose=(n:number)=>{if(n===holeIndex)return;onHole(checkedIndex(n+1)+1);};
 const tap=(x:number,y:number)=>{if(!bounds.width||imageHole!==selected.number)return;if(x>=mapWidth)return;const adjusted=unzoomMapTap({x,y},fit,zoom,pan);if(!adjusted)return;const p=fittedTap(adjusted,mapWidth,bounds.height,v);if(!p)return;setObservedAt(Date.now());if(mode==='preview'&&placingStart){setVirtualStart(p);setPlacingStart(false);return;}setTargetState({key:selectionKey,point:p,shape:select(p,shapes,12/(fit.scale*zoom))});};
 const mapViewport = <View testID="map-viewport" onLayout={e=>setBounds(e.nativeEvent.layout)} style={{width:'100%',height,flexShrink:0,borderRadius:14,overflow:'hidden',backgroundColor:'#DFE5D8'}}>
 <View pointerEvents="none" style={{position:'absolute',left:display.left,top:display.top,width:display.width,height:display.height}}>
 <Image testID="hole-artwork" key={imageKey} onLoad={()=>setLoaded({key:imageKey,hole:selected.number})} source={selected.image} style={{width:display.width,height:display.height}} resizeMode="contain"/>
 <Svg testID="hole-overlay" width={display.width} height={display.height} preserveAspectRatio="xMidYMid meet" viewBox={`0 0 ${v.width} ${v.height}`} style={StyleSheet.absoluteFill} pointerEvents="none">
 {shape&&<Path d={path(shape)} fill="#F8DC7766" stroke="#FFF3A8" strokeWidth={2} fillRule="evenodd"/>}
 {valid&&player&&point&&<Line x1={player.x} y1={player.y} x2={point.x} y2={point.y} stroke="#FFFFFF" strokeWidth={1.8}/>}
 {playerVisible&&player&&<Circle cx={player.x} cy={player.y} r={mode==='preview'?7:5} fill={mode==='preview'?'#F5F2E9':'#2488EE'} stroke={mode==='preview'?'#C2A46A':'white'} strokeWidth={2}/>}
 {point&&<><Circle testID="selected-target" cx={point.x} cy={point.y} r={7} fill="#C2A46A" stroke="white" strokeWidth={2}/><Circle cx={point.x} cy={point.y} r={2} fill="#153F35"/></>}
 </Svg></View>
 {imageHole!==selected.number&&<Text pointerEvents="none" style={{position:'absolute',top:height/2,alignSelf:'center',backgroundColor:'#F5F2E9'}}>Loading local map…</Text>}
 <Pressable testID="map-tap-surface" accessibilityLabel={`Hole ${selected.number} map. Tap a mapped feature or map point for straight-line yardage`} onPress={e=>tap(e.nativeEvent.locationX,e.nativeEvent.locationY)} style={StyleSheet.absoluteFill}/>
 <MapControlRail onFit={()=>{setZoom(1);setPan({x:0,y:0});}} onZoomIn={()=>setZoom(z=>Math.min(4,z*1.25))} onZoomOut={()=>setZoom(z=>Math.max(1,z/1.25))} onLeft={()=>setPan(p=>({...p,x:p.x+40}))} onRight={()=>setPan(p=>({...p,x:p.x-40}))}/>
 </View>;
 // Presentation-only preview: full-width artwork, overlay controls, source coordinates unchanged.
 if(previewOnly)return <View testID="integrated-otterkill" style={{gap:8}}>
  <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}>
   <View style={{flexDirection:'row',gap:10,alignItems:'baseline'}}><Text testID="hole-title" style={s.previewTitle}>Hole {String(selected.number).padStart(2,'0')}</Text><Text testID="hole-metadata" style={s.previewCaption}>Map par {facts.par??data.par??'—'}</Text></View>
   <Text style={s.previewBadge}>MAP PREVIEW</Text>
  </View>
  <ScrollView horizontal showsHorizontalScrollIndicator={false} testID="hole-selector" accessibilityLabel="Select a hole in the current round" contentContainerStyle={{gap:5,paddingVertical:2}}>
   {holes.slice(0,holeCount).map((h,i)=><Pressable key={h.number} testID={`hole-${h.number}`} accessibilityRole="button" accessibilityState={{selected:i===holeIndex}} accessibilityLabel={`Select hole ${h.number}`} style={[s.hole,{backgroundColor:i===holeIndex?'#153F35':'#FFFFFF',borderWidth:1,borderColor:i===holeIndex?'#153F35':'#DCE6DE',borderRadius:22}]} onPress={()=>choose(i)}><Text style={{color:i===holeIndex?'white':'#153F35',fontWeight:'700'}}>{String(h.number).padStart(2,'0')}</Text></Pressable>)}
  </ScrollView>
  {mapViewport}
  <View testID="previous-next" style={{flexDirection:'row',gap:8,alignItems:'center'}}>
   <Pressable testID="previous-hole" accessibilityRole="button" accessibilityLabel="Previous Hole" accessibilityState={{disabled:holeIndex===0}} disabled={holeIndex===0} style={[s.previewArrow,holeIndex===0&&{opacity:.35}]} onPress={()=>choose(adjacentHole(selected.number,-1)-1)}><Text style={s.previewArrowText}>‹</Text></Pressable>
   <View style={{flex:1,alignItems:'center'}}><Text testID="target-yardage" style={s.previewDistance}>{valid?`${Math.round(unit==='yd'?result!.yards!:result!.yards!*.9144)} ${unit}`:'Choose start + target'}</Text><Text style={s.previewCaption}>Virtual start · map estimate</Text></View>
   <Pressable testID="next-hole" accessibilityRole="button" accessibilityLabel="Next Hole" accessibilityState={{disabled:holeIndex===holeCount-1}} disabled={holeIndex===holeCount-1} style={[s.previewArrow,holeIndex===holeCount-1&&{opacity:.35}]} onPress={()=>choose(Math.min(holeCount,adjacentHole(selected.number,1))-1)}><Text style={s.previewArrowText}>›</Text></Pressable>
  </View>
  <View style={{flexDirection:'row',gap:8}}>
   <Pressable accessibilityRole="button" accessibilityState={{selected:placingStart}} style={[s.previewPlacement,placingStart&&{backgroundColor:'#E0ECE4'}]} onPress={()=>setPlacingStart(true)}><Text style={s.previewCaption}>Set start</Text></Pressable>
   <Pressable accessibilityRole="button" accessibilityState={{selected:!placingStart}} style={[s.previewPlacement,!placingStart&&{backgroundColor:'#E0ECE4'}]} onPress={()=>setPlacingStart(false)}><Text style={s.previewCaption}>Set target</Text></Pressable>
   <Pressable accessibilityRole="button" accessibilityLabel="My Golf Bag" style={s.previewPlacement} onPress={onBag}><Text style={s.previewCaption}>My bag</Text></Pressable>
  </View>
  <Text style={s.provenance}>© OpenStreetMap contributors · ODbL · not surveyed or aerial imagery. No live GPS.</Text>
  <Pressable accessibilityRole="button" accessibilityState={{expanded:details}} style={s.details} onPress={()=>setDetails(!details)}><Text style={s.previewCaption}>{details?'Hide details':'Map details & caddie'} {details?'−':'+'}</Text></Pressable>
  {details&&<View style={{gap:8,padding:12,backgroundColor:'#EAF0E9',borderRadius:12}}>
   <Text style={s.previewCaption}>Community-mapped interim preview. Decorative trees are not geographic targets. Distances require an explicitly placed virtual start and target; they are not your GPS position or surveyed yardages.</Text>
   <Text style={s.previewCaption}>Green front/center/back withheld: geometry and green membership are not independently verified. Map par is an export tag, not an independently verified scorecard.</Text>
   <Text style={s.previewCaption}>Tee yards: {facts.yardage??'unavailable'} · stroke index: {facts.strokeIndex??data.strokeIndex??'unavailable'}</Text>
   <Pressable accessibilityRole="button" style={s.details} onPress={onUnit}><Text style={s.previewCaption}>Units: {unit} · change</Text></Pressable>
   <Pressable accessibilityRole="button" style={s.details} onPress={onBag}><Text style={s.previewCaption}>{!hasBag?'Set up My Golf Bag':club?`${club.club.name} · carry estimate`:'Club estimate awaits a target'}</Text></Pressable>
   {edges&&<Text style={s.previewCaption}>Mapped boundary near {Math.round(inUnit(edges.near,unit))} {unit} · far {Math.round(inUnit(edges.far,unit))} {unit}; not named green targets.</Text>}
   <Text style={s.provenance}>https://www.openstreetmap.org/copyright · FairwayMapper owner export. No STRACKA imagery or downloads. Club estimates do not include wind, lie or slope.</Text>
  </View>}
 </View>;
 return <View testID="integrated-otterkill" style={{gap:10}}>
 {previewOnly?<View style={{flexDirection:'row',gap:8}}><Pressable accessibilityRole="button" style={s.details} onPress={()=>setPlacingStart(true)}><Text>Place virtual start</Text></Pressable><Pressable accessibilityRole="button" style={s.details} onPress={()=>setPlacingStart(false)}><Text>Select target</Text></Pressable></View>:<MapModeControls mode={mode} onMode={changeMode} placingStart={placingStart} onPlacement={setPlacingStart} hasStart={virtualStart!==null}/>}
 <Text testID="build-identity" style={{fontSize:11,fontWeight:'700',color:'#153F35'}}>{previewOnly?'OTTERKILL OSM · INTERIM PREVIEW':'PREMIUM P3 · APPROVED OTTERKILL MAPS'}</Text>
 <Text testID="hole-title" style={s.title}>Otterkill · Hole {String(selected.number).padStart(2,'0')}</Text><Text testID="hole-metadata">Par {facts.par??data.par??'—'} · Stroke index {facts.strokeIndex??data.strokeIndex??'—'} · Tee yards {facts.yardage??'unavailable'}</Text>
 {course.tees.length>1?<Pressable accessibilityRole="button" style={s.details} onPress={onTee}><Text>Tee: {course.tees[teeIndex]?.name??'unavailable'} · change</Text></Pressable>:<Text>Tee: {course.tees[teeIndex]?.name??'unavailable in this source'}</Text>}
 <Text style={{fontSize:10,color:'#52614F'}}>Map par / stroke index use export tags when scorecard fields are unavailable.</Text>
 <Text style={{fontWeight:'700',color:'#153F35'}}>Select Hole · 01–{String(holeCount).padStart(2,'0')}</Text>
 <View testID="hole-selector" accessibilityLabel="Select a hole in the current round" style={{flexDirection:'row',flexWrap:'wrap',gap:4}}>{holes.slice(0,holeCount).map((h,i)=><Pressable key={h.number} testID={`hole-${h.number}`} accessibilityRole="button" accessibilityState={{selected:i===holeIndex}} accessibilityLabel={`Select hole ${h.number}`} style={[s.hole,{backgroundColor:i===holeIndex?'#153F35':'#E0E6DA'}]} onPress={()=>choose(i)}><Text style={{color:i===holeIndex?'white':'#153F35',fontWeight:'700'}}>{String(h.number).padStart(2,'0')}</Text></Pressable>)}</View>
 {mapViewport}
 <View testID="previous-next" style={{flexDirection:'row',gap:8}}>
 <Pressable testID="previous-hole" accessibilityRole="button" accessibilityLabel="Previous Hole" accessibilityState={{disabled:holeIndex===0}} disabled={holeIndex===0} style={[s.nav,holeIndex===0&&{opacity:.35}]} onPress={()=>choose(adjacentHole(selected.number,-1)-1)}><Text style={{color:'#153F35',fontWeight:'700'}}>‹ Previous Hole</Text></Pressable>
 <Pressable testID="next-hole" accessibilityRole="button" accessibilityLabel="Next Hole" accessibilityState={{disabled:holeIndex===holeCount-1}} disabled={holeIndex===holeCount-1} style={[s.nav,holeIndex===holeCount-1&&{opacity:.35}]} onPress={()=>choose(Math.min(holeCount,adjacentHole(selected.number,1))-1)}><Text style={{color:'#153F35',fontWeight:'700'}}>Next Hole ›</Text></Pressable>
 </View>
 <Text style={{fontSize:10,color:'#52614F'}}>Decorative edge trees · not surveyed</Text>
 <View style={s.panel}><Text style={{color:'#E2C68C'}}>{shape?`Nearby mapped ${shape.kind.replace('_hazard','')}`:'Map-selected target'}</Text><Text testID="target-yardage" style={s.distance}>{valid?`${Math.round(unit==='yd'?result!.yards!:result!.yards!*.9144)} ${unit}`:`— ${unit}`}</Text><Text style={{color:'white'}}>{result?.issue?.startsWith('More than')?'Move closer to the course to see yardages':valid?(mode==='preview'?'Map-based estimate · from virtual start':'Straight-line GPS estimate · actual position'):mode==='preview'?(measured.issue??'Place a start and target'):target?locationMessage(gps.fix,gps.active,gps.error,now):'Tap a feature or map point'}</Text></View>
 {previewOnly&&<Pressable accessibilityRole="button" accessibilityState={{expanded}} style={s.details} onPress={()=>setExpanded(v=>!v)}><Text>{expanded?'Hide caddie & units':'Show caddie & units'}</Text></Pressable>}
 {(!previewOnly||expanded)&&<>
 <Pressable testID="club-advice" accessibilityRole="button" style={s.details} onPress={onBag}><Text style={{fontWeight:'700',color:'#153F35'}}>{!hasBag?'SET UP MY BAG':club?`${club.club.name} · saved carry ${Math.round(unit==='yd'?club.club.carryYards!:club.club.carryYards!*.9144)} ${unit} · estimate${club.beyondBag?' · beyond longest carry':''}`:mode==='preview'?'Move the target away from the virtual start':'Club estimate awaits target / GPS'}</Text></Pressable>
 <Pressable style={s.details} onPress={onUnit}><Text>Units: {unit} · change</Text></Pressable>
 {!previewOnly&&<View testID="map-scoring"><Pressable accessibilityRole="button" accessibilityLabel={`Open full scorecard · Hole ${holeNumber}`} style={s.button} onPress={onScorecard}><Text style={{color:'white'}}>Open full scorecard · Hole {holeNumber}</Text></Pressable>{scoreEntry}</View>}
 </>}
 <Text testID="gps-status">{mode==='preview'?'COURSE PREVIEW · phone GPS is not used for these measurements.':gpsReadout(fix,gps.active,gps.error,now)}</Text>
 {mode==='live'&&<Pressable accessibilityRole="button" accessibilityLabel="Retry GPS" style={s.button} onPress={()=>void gps.start()}><Text style={{color:'white'}}>Retry GPS</Text></Pressable>}
 {shape&&<Text style={{fontSize:12}}>Nearby mapped feature · {shape.candidate?'membership unreviewed':'unassigned / shared context'}</Text>}
 {edges&&<Text>Mapped boundary near {Math.round(inUnit(edges.near,unit))} {unit} · far {Math.round(inUnit(edges.far,unit))} {unit} ({mode==='preview'?'map-based estimates from virtual start':'live GPS estimates'})</Text>}
 <Pressable style={s.details} onPress={()=>setDetails(!details)}><Text>{details?'Hide details':'Mapping & GPS details'}</Text></Pressable>
 {details&&<>
 {shape&&<Text>Hole membership {shape.candidate?'unreviewed candidate':'unassigned / shared course context'}. Geometry is community mapped; survey accuracy unknown.</Text>}
 <Text>Green front/center/back withheld: green membership and geographic accuracy are not independently verified. Boundary near/far use the virtual start in Preview or actual fix in Live, not named green targets.</Text>
 <Text>Club advice: use the main app’s saved My Bag. Advice uses your saved personal carries; estimates do not include wind, lie or slope.</Text>
 {!previewOnly&&<Text>Quick scoring and the full scorecard use the same local draft and current hole. No authenticated account storage is configured.</Text>}
 <Text style={{fontSize:11}}>© OpenStreetMap contributors · ODbL · https://www.openstreetmap.org/copyright. FairwayMapper owner export. Decorative trees are not geographic targets. Taps on artwork outside mapped polygons are arbitrary coordinate targets, never surveyed obstacles.</Text>
 {target&&<Text style={{fontSize:11}}>Target {target.latitude.toFixed(6)}, {target.longitude.toFixed(6)} · {shape?.exportId??'arbitrary point'}</Text>}
 </>}
 <Text style={{fontSize:10,color:'#52614F'}}>© OpenStreetMap contributors · ODbL</Text>
 </View>;
}
const s=StyleSheet.create({previewTitle:{fontFamily:editorialFont,fontSize:22,lineHeight:27,color:'#153F35'},previewCaption:{fontSize:12,lineHeight:17,color:'#52685D'},previewBadge:{fontSize:9,fontWeight:'700',letterSpacing:.6,color:'#52685D'},previewArrow:{width:44,height:44,alignItems:'center',justifyContent:'center',backgroundColor:'#FFFFFF',borderRadius:22},previewArrowText:{fontSize:27,color:'#153F35'},previewDistance:{fontSize:19,lineHeight:25,fontWeight:'600',color:'#153F35'},previewPlacement:{minHeight:44,flex:1,alignItems:'center',justifyContent:'center',borderRadius:10,backgroundColor:'#FFFFFF'},provenance:{fontSize:10,lineHeight:14,color:'#52685D'},nav:{minHeight:48,flex:1,alignItems:'center',justifyContent:'center',backgroundColor:'#FFFEFA',borderColor:'#C2A46A',borderWidth:1,borderRadius:10},hole:{minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center',borderRadius:8},brand:{fontSize:22,fontWeight:'700',color:'#153F35'},title:{fontFamily:editorialFont,fontSize:23,fontWeight:'500',color:'#153F35'},panel:{backgroundColor:'#153F35',padding:10,borderRadius:10},distance:{color:'white',fontSize:28,fontWeight:'700'},details:{minHeight:44,justifyContent:'center'},button:{backgroundColor:'#153F35',padding:14,minHeight:48,borderRadius:8}});
