import {syntheticSnapshot,clearSnapshot} from '../domain/explorerSnapshot';
import type {CourseExplorerSnapshot,SnapshotListener} from '../domain/explorerSnapshot';
import {MapModeControls} from './MapModeControls';
import {mapMeasurement,reviewedPreviewTees} from '../domain/mapMeasurement';
import type {MeasurementMode,PreviewTee} from '../domain/mapMeasurement';
// Native renderer for already-reviewed normalized hole geometry. No client/storage/GPS ownership.
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {View,Text,Pressable,Image,useWindowDimensions} from 'react-native';
import {MapControlRail} from './MapChrome';
import {reviewedImage,imagePlacement,fitHoleCamera} from '../domain/reviewedImagery';
import type {ReviewedHoleImagery} from '../domain/reviewedImagery';
import {ProviderMapArtwork} from './ProviderMapArtwork';
import type {Coordinate,Club,Fix,Hole,Unit} from '../domain/types';
import {fitCamera,project,unproject,zoomCamera,panCamera,MERCATOR_LIMIT} from '../domain/mapProjection';
import {mapCoordinates,selectMapTarget,tappedDistance} from '../domain/holeGeometry';
import type {HoleMapData,MapTarget} from '../domain/holeGeometry';
import {providerMapData} from '../domain/providerMap';
import {fixIssue,inUnit,recommend,validCoordinate,rangeTo,targetReliable} from '../domain/golf';
import {Button,colors,Note,s} from './ui';
import {StatusPanel} from './HostPresentation';
export type ReferenceMarker={coordinate:Coordinate;label:string};
export type {PreviewTee} from '../domain/mapMeasurement';
export type ProviderHoleMapProps={courseId:string;fetchedAt:number;hole:Hole;source:string;license:string;fix:Fix|null;now:number;unit:Unit;clubs:Club[];expiresAt:number;referenceMarkers?:ReferenceMarker[];demo?:boolean;mode?:MeasurementMode;onModeChange?:(mode:MeasurementMode)=>void;previewTees?:PreviewTee[];onSnapshot?:SnapshotListener;reviewedImagery?:ReviewedHoleImagery};
export function ProviderVector({courseId,fetchedAt,hole,source,license,fix,now,unit,clubs,expiresAt,referenceMarkers=[],demo=false,mode:controlledMode,onModeChange,previewTees=[],onSnapshot,reviewedImagery}:ProviderHoleMapProps){
 const window=useWindowDimensions(),height=Math.round(Math.max(280,Math.min(420,window.height*.42)));
 const[expanded,setExpanded]=useState(true),[details,setDetails]=useState(false),[loadedImage,setLoadedImage]=useState(''),[failedImage,setFailedImage]=useState(''),[imageRetry,setImageRetry]=useState(0);
 const[width,setWidth]=useState(0),[localMode,setLocalMode]=useState<MeasurementMode>('live'),[placingStart,setPlacingStart]=useState(true);
 const lastEvent=useRef<CourseExplorerSnapshot|null>(null),snapshotListener=useRef(onSnapshot);
 const mode=controlledMode??localMode;
 const data=useMemo(()=>providerMapData(courseId,hole,source,license,fetchedAt),[courseId,hole,source,license,fetchedAt]);
 const[cameraState,setCameraState]=useState<{data:HoleMapData|null;width:number;height:number;value:ReturnType<typeof fitCamera>}|null>(null);
 const[targetState,setTargetState]=useState<{data:HoleMapData|null;value:MapTarget|null;sampledAt:number}|null>(null);
 // Derive reset on source/layout change; state updates happen only in touch/layout events.
 const target=targetState?.data===data?targetState.value:null;
 const setCamera=(value:ReturnType<typeof fitCamera>)=>setCameraState({data,width,height,value});
 const setTarget=(value:MapTarget|null)=>setTargetState({data,value,sampledAt:now});
 const[startState,setStartState]=useState<{data:HoleMapData|null;coordinate:Coordinate;expiresAt:number;sampledAt:number}|null>(null);
 const virtualStart=startState?.data===data&&startState.expiresAt>now?startState.coordinate:null;
 const fittedCamera=useMemo(()=>width&&data?fitHoleCamera([...mapCoordinates(data),...(target?[target]:[]),...(virtualStart?[virtualStart]:[])],width,height):null,[width,height,data,target,virtualStart]);
 const camera=cameraState?.data===data&&cameraState.width===width&&cameraState.height===height?cameraState.value:fittedCamera;
 const changeMode=(next:MeasurementMode)=>{if(next===mode)return;if(onSnapshot){const prior=lastEvent.current??syntheticSnapshot({demo,courseId,license,hole:hole.number,mode,unit,now,sampledAt:fetchedAt,sourceExpiresAt:expiresAt,targetSelected:false,distanceMeters:null});if(prior)onSnapshot(clearSnapshot(prior,'transition'));}setLocalMode(next);setStartState(null);setTarget(null);setPlacingStart(true);onModeChange?.(next);};
 const ready=data!==null;
 const sourceReady=Number.isFinite(now)&&Number.isFinite(fetchedAt)&&fetchedAt>=0&&fetchedAt<=now&&Number.isFinite(expiresAt)&&expiresAt>now&&expiresAt>fetchedAt;
 const measured=mapMeasurement(mode,virtualStart,fix,target,now);
 const distance=sourceReady&&data?(mode==='preview'?measured.meters:tappedDistance(fix,target,data,now)):null,club=distance!==null?recommend(clubs,distance/.9144):null;
 const observation=syntheticSnapshot({demo,courseId,license,hole:hole.number,mode,unit,now,sampledAt:mode==='live'?(fix?.timestamp??fetchedAt):Math.max(targetState?.data===data?targetState.sampledAt:fetchedAt,startState?.data===data?startState.sampledAt:fetchedAt),sourceExpiresAt:expiresAt,targetSelected:target!==null,distanceMeters:distance,unavailable:!ready||!sourceReady||mode==='live'&&!!fixIssue(fix,now)});
 const observationKey=JSON.stringify(observation);
 useEffect(()=>{if(snapshotListener.current&&!onSnapshot&&lastEvent.current){snapshotListener.current(clearSnapshot(lastEvent.current,'unmount'));lastEvent.current=null;}snapshotListener.current=onSnapshot;},[onSnapshot]);
 useEffect(()=>{const event=JSON.parse(observationKey) as ReturnType<typeof syntheticSnapshot>;if(!event||!snapshotListener.current)return;lastEvent.current=event;snapshotListener.current(event);},[observationKey]);
 useEffect(()=>()=>{if(lastEvent.current&&demo)snapshotListener.current?.(clearSnapshot(lastEvent.current,'unmount'));lastEvent.current=null;},[demo,courseId,hole.number,fetchedAt,expiresAt]);
 if(!sourceReady)return <StatusPanel title="Course data expired" detail="No automatic refresh or paid request. Targets and yardages disabled."/>;
 if(!ready||!data)return <StatusPanel title="Hole map unavailable" detail="No reviewed hole geometry. Choose another mapped hole. Missing tee, green and hazard positions are not inferred."/>;
 const hasBag=recommend(clubs,100)!==null;
 const point=target&&camera?project(camera,target):null;const player=camera?(mode==='preview'?(virtualStart?project(camera,virtualStart):null):fix&&!fixIssue(fix,now)&&Math.abs(fix.latitude)<=MERCATOR_LIMIT?project(camera,fix):null):null;
 const tees=reviewedPreviewTees(previewTees,courseId,hole.number,license,now).filter(t=>selectMapTarget(data,t.coordinate));
 const pick=(coordinate:Coordinate)=>{const mapped=selectMapTarget(data,coordinate);if(!mapped)return;if(camera)setCamera(camera);if(mode==='preview'&&placingStart){setStartState({data,coordinate:{latitude:mapped.latitude,longitude:mapped.longitude},expiresAt,sampledAt:now});setPlacingStart(false);}else setTarget(mapped);};
 const image=reviewedImage(reviewedImagery,data,expiresAt,now,demo),imageKey=image?`${image.imageId}:${image.fetchedAt}:${image.expiresAt}`:'',imageVisible=!!image&&loadedImage===imageKey&&failedImage!==imageKey;
 const imageBox=image&&camera?imagePlacement(image,camera):null;
 const greenDistance=(key:'front'|'center'|'back')=>{const t=hole.targets?.[key];if(!targetReliable(t))return null;return mode==='preview'?mapMeasurement('preview',virtualStart,null,t!,now).meters:rangeTo(fix,t,now);};
 const greens=(['front','center','back']as const).map(key=>({key,distance:greenDistance(key)}));
 return <View style={{gap:8}}>
  <MapModeControls compact demo={demo} mode={mode} onMode={changeMode} placingStart={placingStart} onPlacement={setPlacingStart} hasStart={virtualStart!==null}/>
  {mode==='preview'&&<View style={{gap:4}}>{tees.map(t=><Button key={t.id} title={`Use tee reference · ${t.label}`} secondary onPress={()=>{setStartState({data,coordinate:t.coordinate,expiresAt:Math.min(expiresAt,t.expiresAt),sampledAt:now});setPlacingStart(false);setTarget(null);}}/>)}{!tees.length&&<Note>Reviewed tee unavailable · place a virtual start.</Note>}</View>}
  <View testID="provider-vector-viewport" onLayout={e=>{const w=e.nativeEvent.layout.width;if(Number.isFinite(w)&&w>0)setWidth(w);}} style={{height,width:'100%',backgroundColor:'#D9E0CA',borderRadius:16,borderWidth:1,borderColor:'#AFB99E',overflow:'hidden'}}>
   {camera&&<>
    {image&&imageBox&&failedImage!==imageKey&&<Image testID="reviewed-hole-image" key={`${image.imageId}:${imageRetry}`} source={{uri:image.dataUri}} resizeMode="stretch" style={{position:'absolute',...imageBox}} onLoad={()=>setLoadedImage(imageKey)} onError={()=>{setLoadedImage('');setFailedImage(imageKey);}}/>}
    <ProviderMapArtwork photographic={imageVisible} camera={camera} hole={hole} player={player} target={point} preview={mode==='preview'} references={referenceMarkers.filter(m=>validCoordinate(m.coordinate)&&Math.abs(m.coordinate.latitude)<=MERCATOR_LIMIT).map(m=>m.coordinate)}/>
    <Pressable testID="provider-map-tap" accessibilityRole="button" accessibilityLabel="Tap provider map for straight-line distance" style={{position:'absolute',left:0,right:0,top:0,bottom:0}} onPress={e=>{const x=e.nativeEvent.locationX,y=e.nativeEvent.locationY;if(Number.isFinite(x)&&Number.isFinite(y))pick(unproject(camera,{x,y}));}}/>
    <MapControlRail onFit={()=>setCamera(fittedCamera)} onZoomIn={()=>setCamera(zoomCamera(camera,camera.zoom+1))} onZoomOut={()=>setCamera(zoomCamera(camera,camera.zoom-1))} onLeft={()=>setCamera(panCamera(camera,40,0))} onRight={()=>setCamera(panCamera(camera,-40,0))}/>
   </>}
  </View>
  <Text testID="map-surface-status" style={{fontSize:11,lineHeight:16,color:colors.muted}}>{imageVisible?image!.attribution:image&&failedImage!==imageKey?'Loading reviewed image · map fallback active':demo?'SIMULATED · vector fallback · no real aerial available':'Vector fallback · authorized aerial unavailable'}</Text>
  {image&&failedImage===imageKey&&<Button title="Retry image" secondary onPress={()=>{setFailedImage('');setImageRetry(v=>v+1);}}/>}
  <View testID="provider-yardage-panel" style={{backgroundColor:colors.forest,borderRadius:16,padding:12,gap:6}}>
   <Pressable accessibilityRole="button" accessibilityLabel={expanded?'Collapse yardage and caddie':'Expand yardage and caddie'} accessibilityState={{expanded}} onPress={()=>setExpanded(v=>!v)} style={{minHeight:44,justifyContent:'center'}}>
    <Text style={{color:'#E5D3A9',fontSize:10,fontWeight:'700',letterSpacing:1.2}}>{mode==='preview'?'MAP ESTIMATE':demo?'SIMULATED DISTANCE':'STRAIGHT-LINE GPS'} · {expanded?'HIDE':'SHOW'}</Text>
    <Text testID="provider-target-distance" style={[s.title,{color:'#FFFFFF',fontSize:distance===null?17:28,lineHeight:distance===null?23:34,fontVariant:['tabular-nums']}]}>{distance===null?'Target yardage unavailable':`${Math.round(inUnit(distance,unit))} ${unit}`}</Text>
   </Pressable>
   {expanded&&<>
    <View style={{flexDirection:'row',gap:6}}>{greens.map(g=><View key={g.key} style={{flex:1,minWidth:0,alignItems:'center'}}><Text style={{color:'#E5D3A9',fontSize:10}}>{g.key.toUpperCase()}</Text><Text testID={`green-${g.key}`} style={{color:'#FFFFFF',fontSize:19,lineHeight:26}}>{g.distance===null?'—':`${Math.round(inUnit(g.distance,unit))} ${unit}`}</Text></View>)}</View>
    <Text style={{color:'#F3E9D2',fontSize:11,lineHeight:16}}>{greens.every(g=>g.distance===null)?'Verified green targets unavailable':mode==='preview'?'Green map estimates · virtual start':'Green GPS estimates · actual position'}</Text>
    <Text style={{color:'#FFFFFF',fontSize:12,lineHeight:18}}>{target?.label||'Tap a mapped feature or point.'} {mode==='preview'?'Map-based estimate · virtual start, not phone GPS.':demo?'SIMULATED · not actual phone GPS.':'Straight-line estimate · fresh foreground GPS required.'}</Text>
    {mode==='live'&&fix&&!fixIssue(fix,now)&&<Text style={{color:'#F3E9D2',fontSize:11,lineHeight:16}}>{demo?'SIMULATED · ':''}Accuracy ±{Math.round(fix.accuracy!)} m · age {Math.max(0,Math.round((now-fix.timestamp)/1000))} s</Text>}
    {distance===null&&measured.issue&&<Text style={{color:'#FFFFFF',fontSize:12,lineHeight:18}}>{measured.issue}</Text>}
    <View testID="provider-club-panel" style={{backgroundColor:'#F5F2E9',borderRadius:12,padding:10,gap:4}}><Text style={s.eyebrow}>PERSONAL CADDIE</Text><Note>{club?`${club.club.name} · entered carry ${club.club.carryYards} yd · estimate only${club.beyondBag?' · Beyond longest entered carry; consider a layup.':''}`:hasBag?'Move the target away from the start for a club estimate.':'SET UP MY BAG · no saved carry distances available.'}</Note></View>
   </>}
  </View>
  <Pressable accessibilityRole="button" accessibilityLabel={details?'Hide map details':'Map details'} accessibilityState={{expanded:details}} onPress={()=>setDetails(v=>!v)} style={{minHeight:44,justifyContent:'center'}}><Text style={s.label}>{details?'Hide map details':'Map details'} · {details?'−':'+'}</Text></Pressable>
  {details&&<View style={{gap:6}}><Note>{demo?'DEMO synthetic vector geometry · simulated GPS only.':'Reviewed source geometry · survey accuracy not assumed.'}</Note><Note>Only mapped features are drawn. Background rough/texture is decorative. Fairway, green, bunker, water and tee geometry remain separate from imagery.</Note>{referenceMarkers.length>0&&<Note>{referenceMarkers.map(m=>m.label).join(' · ')} · reference markers, not inferred green targets.</Note>}<Note>{source} · {license}. No refresh, paid request or licensed caching occurs here.</Note>{reviewedImagery&&!image&&<Note>Image unavailable: identity, source rights, extent, lifetime or in-memory format was not accepted. No fictional artwork is substituted.</Note>}</View>}
 </View>;
}

// Stable integration name; legacy ProviderVector imports retain identical behavior.
export const ProviderHoleMap=ProviderVector;
