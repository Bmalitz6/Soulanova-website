import React,{useEffect,useMemo,useState} from 'react';
import {Platform,SafeAreaView,ScrollView,StatusBar as NativeStatusBar,Text,View} from 'react-native';
import {StatusBar} from 'expo-status-bar';
import {Button,Card,Note,s} from './ui';
import {ProviderVector} from './ProviderHoleMap';
import {Bag} from './Bag';
import {makeExplorerFixture,demoCourseGroupSelection} from '../demo/courseGroupFixture';
import {syntheticFix} from '../demo/explorerSession';
import type {DemoGPSState} from '../demo/explorerSession';
import {fixIssue} from '../domain/golf';
import type {Club,Unit} from '../domain/types';
import type {SourceId} from '../domain/strackaCourseGroup';
export function CourseGroupDemo(){
 const[session]=useState(()=>({raw:makeExplorerFixture(),fetchedAt:Date.now()}));
 const[selection,setSelection]=useState<{courseId:SourceId;teeId:SourceId;hole:number}>({courseId:101,teeId:10,hole:1});
 const[details,setDetails]=useState(false),[clock,setClock]=useState(Date.now),[gps,setGPS]=useState<DemoGPSState>('ready'),[mapped,setMapped]=useState(true),[unit,setUnit]=useState<Unit>('yd'),[bagOpen,setBagOpen]=useState(false),[clubs,setClubs]=useState<Club[]>([]);
 useEffect(()=>{const timer=setInterval(()=>setClock(Date.now()),1000);return()=>clearInterval(timer);},[]);
 const model=useMemo(()=>{try{return{value:demoCourseGroupSelection(session.raw,selection.courseId,selection.teeId,session.fetchedAt,session.fetchedAt,mapped)};}catch{return{error:'DEMO source expired or selection invalid. Relaunch this synthetic review; no provider request is made.'};}},[session,selection.courseId,selection.teeId,mapped]);
 const expired=!!model.value&&model.value.record.provenance.expiresAt<=clock;
 const record=expired?undefined:model.value?.record,group=model.value?.group,course=group?.courses.find(c=>c.courseId===selection.courseId),tee=course?.tees.find(t=>t.teeId===selection.teeId),hole=record?.course.holes.find(h=>h.number===selection.hole),sourceHole=expired?undefined:tee?.holes.find(h=>h.holeNumber===selection.hole);
 const fix=syntheticFix(sourceHole,gps,clock),markers=sourceHole?.points.map(p=>({coordinate:p.coordinate,label:(p.field==='teeGPSCoordinate'?'Gold dot: ':'White dot: ')+p.field.replace('GPSCoordinate',' reference')}))??[];
 return <SafeAreaView style={[s.page,Platform.OS==='android'&&{paddingTop:NativeStatusBar.currentHeight??0}]}><StatusBar style="dark"/><ScrollView testID="course-group-demo" style={{flex:1}} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
  <Text accessibilityRole="header" style={s.title}>SoulGolf · Explorer DEMO 2</Text>
  <Note>OFFLINE • FICTIONAL COURSE + SIMULATED GPS. No STRACKA calls, credentials or member-storage access.</Note>
  {bagOpen?<><Button title="Back to DEMO hole" secondary onPress={()=>setBagOpen(false)}/><Bag clubs={clubs} unit={unit} sessionOnly onSave={async bag=>{setClubs(bag);}}/></>:<>
  {model.error?<Card><Note>{model.error}</Note></Card>:null}
  {expired?<Card><Note>DEMO source window expired. Relaunch to create a new fictional session; no real data is refreshed.</Note></Card>:null}
  <Card><View style={s.row}>{group?.courses.map(c=><View key={`${typeof c.courseId}:${c.courseId}`} style={{flex:1,minWidth:0}}><Button title={c.name} secondary={c.courseId!==selection.courseId} onPress={()=>setSelection({courseId:c.courseId,teeId:c.tees[0].teeId,hole:1})}/></View>)}</View>
   <View style={s.row}>{course?.tees.map(t=><View key={`${typeof t.teeId}:${t.teeId}`} style={{flex:1,minWidth:0}}><Button title={t.teeName} secondary={t.teeId!==selection.teeId} onPress={()=>setSelection(v=>({...v,teeId:t.teeId,hole:1}))}/></View>)}</View></Card>
  <ScrollView horizontal accessibilityLabel="DEMO hole selector" showsHorizontalScrollIndicator contentContainerStyle={{gap:6}}>{tee?.holes.map(h=><Button key={h.holeId} title={`Hole ${String(h.holeNumber).padStart(2,'0')}`} secondary={h.holeNumber!==selection.hole} onPress={()=>setSelection(v=>({...v,hole:h.holeNumber}))}/>)}</ScrollView>
  {record&&hole?<Card><Text style={s.label}>DEMO hole {hole.number} · Par {hole.par??'Unavailable'} · {tee?.teeName}</Text><Note>Published DEMO yardage: {hole.teeYardages?.[tee?.teeName??'']??'Unavailable'} yd · separate from GPS distance.</Note>
   <ProviderVector key={`${record.course.id}:${hole.number}:${mapped}:${gps}`} courseId={record.course.id} fetchedAt={record.provenance.fetchedAt} expiresAt={record.provenance.expiresAt} hole={hole} source={record.provenance.attribution} license={record.provenance.license} referenceMarkers={markers} fix={fix} now={clock} unit={unit} clubs={clubs} demo/>
   <View style={s.row}><View style={{flex:1,minWidth:0}}><Button title="Previous DEMO hole" secondary disabled={selection.hole===1} onPress={()=>setSelection(v=>({...v,hole:v.hole-1}))}/></View><View style={{flex:1,minWidth:0}}><Button title="Next DEMO hole" secondary disabled={selection.hole===(tee?.holes.length??0)} onPress={()=>setSelection(v=>({...v,hole:v.hole+1}))}/></View></View>
  </Card>:null}
  <Note>SIMULATED GPS: {gps==='ready'?(fix?'Ready · ±5 m · fictional position':'Unavailable · no fixture location for this hole'):gps==='stale'?'Location outdated — retry':gps==='inaccurate'?'Inaccurate · ±75 m':'Unavailable · permission denied fixture'}. {fixIssue(fix,clock)||'Tap a target for straight-line DEMO distance.'}</Note>
  <View style={[s.row,{flexWrap:'wrap'}]}>{(['ready','stale','inaccurate','unavailable'] as const).map(value=><Button key={value} title={`GPS ${value}`} secondary={gps!==value} onPress={()=>setGPS(value)}/>)}</View>
  <Button title="Open DEMO My Golf Bag" secondary onPress={()=>setBagOpen(true)}/><Note>{clubs.length?`${clubs.length} session clubs saved. Advice uses only entered carries; putter excluded.`:'SET UP MY BAG · no carry distances entered.'} No real bag is read or modified.</Note>
  <View style={[s.row,{flexWrap:'wrap'}]}><Button title={mapped?'Show unverified geometry state':'Show approved DEMO geometry'} secondary onPress={()=>setMapped(v=>!v)}/><Button title={unit==='yd'?'Use meters':'Use yards'} secondary onPress={()=>setUnit(v=>v==='yd'?'m':'yd')}/></View>
  <Note>Front / center / back: unavailable. Named reference fields do not establish verified green targets. Aerial imagery unavailable.</Note>
  <Button title={details?'Hide DEMO source details':'Show DEMO source details'} secondary onPress={()=>setDetails(v=>!v)}/>
  {details?<Card><Note>courseGroupId {group?.courseGroupId}; courseId {selection.courseId}; teeId {selection.teeId}; holeId {sourceHole?.holeId}. Facility coordinate is a group reference, never a green target.</Note><Note>Top-level DEMOHoleId/DEMOHoleNumber and closed polygon interpretation are synthetic-only approvals. All five kinds on North holes are fictional fixtures. South holes intentionally lack geometry. No provider wire values or real-course topology are inferred.</Note></Card>:null}
  </>}
 </ScrollView></SafeAreaView>;
}
