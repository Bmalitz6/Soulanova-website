import {syntheticSnapshot,clearSnapshot} from '../domain/explorerSnapshot';
import type {CourseExplorerSnapshot,SnapshotListener} from '../domain/explorerSnapshot';
import type {MeasurementMode} from '../domain/mapMeasurement';
import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Platform,SafeAreaView,ScrollView,StatusBar as NativeStatusBar,Text,View,Pressable,Image} from 'react-native';
import {StatusBar} from 'expo-status-bar';
import {Button,Card,Note,s} from './ui';
import {ProviderVector} from './ProviderHoleMap';
import {Bag} from './Bag';
import {makeExplorerFixture,demoCourseGroupSelection} from '../demo/courseGroupFixture';
import {syntheticFix} from '../demo/explorerSession';
import type {DemoGPSState} from '../demo/explorerSession';
import {distanceMeters,fixIssue} from '../domain/golf';
import type {Club,Unit,Hole} from '../domain/types';
import type {SourceId} from '../domain/strackaCourseGroup';
export type CourseGroupPresentation={hole:Hole;courseId:string;courseName:string;holeNumbers:number[];teeName:string;courseChoices:{id:SourceId;name:string}[];teeChoices:{id:SourceId;name:string}[];now:number;expiresAt:number;tools:React.ReactNode;onHole:(n:number)=>void;onTee:(id:SourceId)=>void;onCourse:(id:SourceId)=>void;onBag:()=>void};
export function CourseGroupDemo({onSnapshot,onRoundSelection,initialSelection,Presentation}:{initialSelection?:{courseId:SourceId;teeId:SourceId;hole:number};onSnapshot?:SnapshotListener;onRoundSelection?:SnapshotListener;Presentation?:React.ComponentType<CourseGroupPresentation>}={}){
 const[session]=useState(()=>({raw:makeExplorerFixture(),fetchedAt:Date.now()}));
 const[selection,setSelection]=useState<{courseId:SourceId;teeId:SourceId;hole:number}>(initialSelection??{courseId:101,teeId:10,hole:1});
 const[observationAt,setObservationAt]=useState(()=>session.fetchedAt);
 const lastSnapshot=useRef<CourseExplorerSnapshot|null>(null);
 const forwardSnapshot=useCallback<SnapshotListener>(event=>{const next={...event,teeId:selection.teeId,...(event.kind==='snapshot'&&!event.targetSelected?{sampledAt:Math.max(event.sampledAt,observationAt)}:{})};lastSnapshot.current=next;onSnapshot?.(next);},[onSnapshot,selection.teeId,observationAt]);
 const[mapMode,setMapMode]=useState<MeasurementMode>('live');
 const[courseOptions,setCourseOptions]=useState(false),[holeOptions,setHoleOptions]=useState(false);
 const[details,setDetails]=useState(false),[clock,setClock]=useState(Date.now),[gps,setGPS]=useState<DemoGPSState>('ready'),[mapped,setMapped]=useState(true),[unit,setUnit]=useState<Unit>('yd'),[bagOpen,setBagOpen]=useState(false),[clubs,setClubs]=useState<Club[]>([]);
 useEffect(()=>{const timer=setInterval(()=>setClock(Date.now()),1000);return()=>clearInterval(timer);},[]);
 const model=useMemo(()=>{try{return{value:demoCourseGroupSelection(session.raw,selection.courseId,selection.teeId,session.fetchedAt,session.fetchedAt,mapped)};}catch{return{error:'DEMO source expired or selection invalid. Relaunch this synthetic review; no provider request is made.'};}},[session,selection.courseId,selection.teeId,mapped]);
 const changeSelection=(next:typeof selection)=>{if(next.courseId===selection.courseId&&next.teeId===selection.teeId&&next.hole===selection.hole)return;if(lastSnapshot.current&&onSnapshot)onSnapshot(clearSnapshot(lastSnapshot.current,'transition'));setObservationAt(Date.now());setSelection(next);};
 const expired=!!model.value&&model.value.record.provenance.expiresAt<=clock;
 const record=expired?undefined:model.value?.record,group=model.value?.group,course=group?.courses.find(c=>c.courseId===selection.courseId),tee=course?.tees.find(t=>t.teeId===selection.teeId),hole=record?.course.holes.find(h=>h.number===selection.hole),sourceHole=expired?undefined:tee?.holes.find(h=>h.holeNumber===selection.hole);
 // Explicit round selection is separate from map touches/GPS fixtures. Never refresh on clock ticks.
 const roundListener=useRef(onRoundSelection),lastRound=useRef<CourseExplorerSnapshot|null>(null);
 useEffect(()=>{roundListener.current=onRoundSelection;},[onRoundSelection]);
 useEffect(()=>{
  if(!record||!sourceHole){if(lastRound.current)roundListener.current?.(clearSnapshot(lastRound.current,'transition'));return;}
  const start=sourceHole.points.find(p=>p.field==='teeGPSCoordinate')?.coordinate;
  const end=sourceHole.points.find(p=>p.field==='greenGPSCoordinate')?.coordinate;
  const meters=start&&end?distanceMeters(start,end):null;
  const event=syntheticSnapshot({demo:record.course.demo,courseId:record.course.id,license:record.provenance.license,hole:selection.hole,mode:'preview',unit:'m',now:observationAt,sampledAt:observationAt,sourceExpiresAt:record.provenance.expiresAt,targetSelected:meters!==null,distanceMeters:meters});
  if(event){if(event.kind==='snapshot'){event.teeId=selection.teeId;event.round={selectionCourseId:selection.courseId,courseName:record.course.name,par:sourceHole.par??null,referenceYardage:sourceHole.publishedYardage??null};}lastRound.current=event;roundListener.current?.(event);}
 },[record,sourceHole,observationAt,selection.hole,selection.courseId,selection.teeId]);
 useEffect(()=>()=>{if(lastRound.current)roundListener.current?.(clearSnapshot(lastRound.current,'unmount'));},[]);
 const fix=syntheticFix(sourceHole,gps,observationAt),markers=sourceHole?.points.map(p=>({coordinate:p.coordinate,label:(p.field==='teeGPSCoordinate'?'Gold square: ':'White square: ')+p.field.replace('GPSCoordinate',' reference')}))??[];
 const legacyMap=record&&hole?(<ProviderVector onSnapshot={onSnapshot?forwardSnapshot:undefined} key={`${record.course.id}:${hole.number}:${mapped}`} courseId={record.course.id} fetchedAt={record.provenance.fetchedAt} expiresAt={record.provenance.expiresAt} mode={mapMode} onModeChange={setMapMode} hole={hole} source={record.provenance.attribution} license={record.provenance.license} referenceMarkers={markers} previewTees={sourceHole?.points.filter(p=>p.field==='teeGPSCoordinate').map(p=>({id:'DEMO-tee',label:tee?.teeName??'DEMO',coordinate:p.coordinate,courseId:record.course.id,hole:hole.number,verified:true as const,source:'Explicit fictional fixture tee review',license:record.provenance.license,expiresAt:record.provenance.expiresAt}))} fix={fix} now={clock} unit={unit} clubs={clubs} demo/>):null;
 if(Presentation&&record&&hole&&!bagOpen)return <Presentation hole={hole} courseId={record.course.id} courseName={record.course.name} holeNumbers={tee?.holes.map(h=>h.holeNumber)??[]} teeName={tee?.teeName??'DEMO'} courseChoices={group?.courses.map(c=>({id:c.courseId,name:c.name}))??[]} teeChoices={course?.tees.map(t=>({id:t.teeId,name:t.teeName}))??[]} now={clock} expiresAt={record.provenance.expiresAt} tools={legacyMap} onHole={n=>changeSelection({...selection,hole:n})} onTee={id=>changeSelection({...selection,teeId:id,hole:1})} onCourse={id=>changeSelection({courseId:id,teeId:group?.courses.find(c=>c.courseId===id)?.tees[0]?.teeId??10,hole:1})} onBag={()=>setBagOpen(true)}/>;
 return <SafeAreaView style={[s.page,Platform.OS==='android'&&{paddingTop:NativeStatusBar.currentHeight??0}]}><StatusBar style="dark"/><ScrollView testID="course-group-demo" style={{flex:1}} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
  <View style={{flexDirection:'row',alignItems:'center',gap:10}}><Image accessibilityLabel="Soulanova" source={require('../../assets/soulanova-logo.png')} resizeMode="contain" style={{width:44,height:44}}/><View style={{flex:1,minWidth:0}}><Text accessibilityRole="header" style={[s.title,{fontSize:23,lineHeight:28}]}>SoulGolf</Text><Text style={s.eyebrow}>IMMERSIVE EXPLORER 1 · SIMULATED</Text></View></View>
  {bagOpen?<><Button title="Back to DEMO hole" secondary onPress={()=>setBagOpen(false)}/><Bag clubs={clubs} unit={unit} sessionOnly onSave={async bag=>{setClubs(bag);}}/></>:<>
  {model.error?<Card><Note>{model.error}</Note></Card>:null}
  {expired?<Card><Note>DEMO source window expired. Relaunch to create a new fictional session; no real data is refreshed.</Note></Card>:null}
  <View testID="hole-tee-header" style={{flexDirection:'row',gap:4,alignItems:'center'}}>
   <Pressable accessibilityRole="button" accessibilityLabel="Previous DEMO hole" accessibilityState={{disabled:!tee||selection.hole===1}} disabled={!tee||selection.hole===1} onPress={()=>changeSelection({...selection,hole:selection.hole-1})} style={{width:44,height:44,alignItems:'center',justifyContent:'center',opacity:selection.hole===1 ? .4 : 1}}><Text style={{fontSize:25,color:'#153F35'}}>‹</Text></Pressable>
   <Pressable accessibilityRole="button" accessibilityLabel={holeOptions?'Close hole selector':'Choose hole'} accessibilityState={{expanded:holeOptions}} onPress={()=>setHoleOptions(v=>!v)} style={{minHeight:44,flex:1,justifyContent:'center'}}><Text style={s.label}>Hole {String(selection.hole).padStart(2,'0')} ›</Text></Pressable>
   <Pressable accessibilityRole="button" accessibilityLabel="Next DEMO hole" accessibilityState={{disabled:!tee||selection.hole===(tee?.holes.length??0)}} disabled={!tee||selection.hole===(tee?.holes.length??0)} onPress={()=>changeSelection({...selection,hole:selection.hole+1})} style={{width:44,height:44,alignItems:'center',justifyContent:'center',opacity:selection.hole===(tee?.holes.length??0) ? .4 : 1}}><Text style={{fontSize:25,color:'#153F35'}}>›</Text></Pressable>
   <Pressable accessibilityRole="button" accessibilityLabel={courseOptions?'Done choosing course and tee':'Choose course and tee'} accessibilityState={{expanded:courseOptions}} onPress={()=>setCourseOptions(v=>!v)} style={{minHeight:44,flex:1.5,justifyContent:'center',backgroundColor:'#FFFEFA',borderRadius:12,padding:8}}><Text style={s.label}>{tee?.teeName??'Tee —'} ›</Text></Pressable>
  </View>
  {courseOptions&&<Card><View style={s.row}>{group?.courses.map(c=><View key={`${typeof c.courseId}:${c.courseId}`} style={{flex:1,minWidth:0}}><Button title={c.name} secondary={c.courseId!==selection.courseId} onPress={()=>{changeSelection({courseId:c.courseId,teeId:c.tees[0].teeId,hole:1});}}/></View>)}</View>
   <View style={s.row}>{course?.tees.map(t=><View key={`${typeof t.teeId}:${t.teeId}`} style={{flex:1,minWidth:0}}><Button title={t.teeName} secondary={t.teeId!==selection.teeId} onPress={()=>{changeSelection({...selection,teeId:t.teeId,hole:1});}}/></View>)}</View></Card>}
  {holeOptions&&<ScrollView horizontal accessibilityLabel="DEMO hole selector" showsHorizontalScrollIndicator contentContainerStyle={{gap:6}}>{tee?.holes.map(h=><Button key={h.holeId} title={`Hole ${String(h.holeNumber).padStart(2,'0')}`} secondary={h.holeNumber!==selection.hole} onPress={()=>{changeSelection({...selection,hole:h.holeNumber});}}/>)}</ScrollView>}
  {record&&hole?<Card style={{padding:10,gap:8}}><Text style={[s.label,{fontSize:16}]}>Par {hole.par??'Unavailable'} · {tee?.teeName}</Text><Note>DEMO scorecard · {hole.teeYardages?.[tee?.teeName??'']??'Unavailable'} yd · not GPS.</Note>
   {legacyMap}

  </Card>:null}
  {details&&<><Note>SIMULATED GPS: {gps==='ready'?(fix?'Ready · ±5 m · fictional position':'Unavailable · no fixture location for this hole'):gps==='stale'?'Location outdated — retry':gps==='inaccurate'?'Inaccurate · ±75 m':'Unavailable · permission denied fixture'}. {fixIssue(fix,clock)||'Tap a target for straight-line DEMO distance.'}</Note>
  <View style={[s.row,{flexWrap:'wrap'}]}>{(['ready','stale','inaccurate','unavailable'] as const).map(value=><Button key={value} title={`GPS ${value}`} secondary={gps!==value} onPress={()=>{setObservationAt(clock);setGPS(value);}}/>)}</View></>}
  <Button title="Open DEMO My Golf Bag" secondary onPress={()=>setBagOpen(true)}/><Note>{clubs.length?`${clubs.length} session clubs saved. Advice uses only entered carries; putter excluded.`:'SET UP MY BAG · no carry distances entered.'} No real bag is read or modified.</Note>
  {details&&<View style={[s.row,{flexWrap:'wrap'}]}><Button title={mapped?'Show unverified geometry state':'Show approved DEMO geometry'} secondary onPress={()=>setMapped(v=>!v)}/><Button title={unit==='yd'?'Use meters':'Use yards'} secondary onPress={()=>setUnit(v=>v==='yd'?'m':'yd')}/></View>}

  <Button title={details?'Hide DEMO source details':'Show DEMO source details'} secondary onPress={()=>setDetails(v=>!v)}/>
  {details?<Card><Note>courseGroupId {group?.courseGroupId}; courseId {selection.courseId}; teeId {selection.teeId}; holeId {sourceHole?.holeId}. Facility coordinate is a group reference, never a green target.</Note><Note>Top-level DEMOHoleId/DEMOHoleNumber and closed polygon interpretation are synthetic-only approvals. All five kinds on North holes are fictional fixtures. South holes intentionally lack geometry. No provider wire values or real-course topology are inferred.</Note></Card>:null}
  </>}
 </ScrollView></SafeAreaView>;
}
