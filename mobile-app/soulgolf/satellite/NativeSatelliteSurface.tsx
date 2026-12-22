import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {PanResponder,Pressable,Text,View,useWindowDimensions} from 'react-native';
import Svg,{Circle,Line} from 'react-native-svg';
import {editorialFont} from '../canonical/src/components/ui';
import {LockedTargetTrack} from './LockedTargetTrack';
import {createTargetDrag} from './targetDrag';
import {validTouchPoint} from '../touchTarget/model';
import {MappedSurfaceHighlight} from './MappedSurfaceHighlight';
import type {MappedHighlightSet} from './mappedHighlights';
import type {MapPoint,SatelliteCamera} from './model';
import {createProjectionClock} from './annotationProjection';
import {createMeasuredCameraSync} from './cameraSync';
import {createMapControls,type NativeSatelliteControls,type MapPort} from './mapControls';
import {placeCallouts,stableCallouts,type ScreenPoint} from './calloutLayout';
import {CompactYardageCard,yardageCardSize,yardageRows} from './CompactYardageCard';
import type {FlyoverBinding,FlyoverControls} from './holeFlyover';
import {useNativeHoleFlyover} from './useNativeHoleFlyover';
export type ShotGeometry={start:MapPoint;target:MapPoint;green:MapPoint|null;toTargetYards:number|null;toGreenYards:number|null;approximate?:boolean};
export type MapLabel={side?:'Left'|'Right';calculated?:boolean;variant?:'position';key:string;point:MapPoint;label:string;yards?:number;rows?:readonly {label:string;yards?:number}[]};
type AnchoredCallout=ReturnType<typeof placeCallouts>[number]&{coordinate:MapPoint};
const noLabels:MapLabel[]=[];
export function NativeSatelliteSurface({camera,focusRings,chains=[],polygons=[],landmarks=[],mappedHighlights=null,height,width,onReady=()=>{},onMapLayout=()=>{},onImageryReady,interactive=true,cameraLocked=true,lockedTargetAxis=false,labels=noLabels,position=null,previewOrigin=null,target=null,onTarget,onControls,shot=null,flyover,onFlyoverControls}:{shot?:ShotGeometry|null;camera:SatelliteCamera;focusRings?:readonly (readonly MapPoint[])[];landmarks?:readonly {key:string;point:MapPoint;label:string}[];polygons?:readonly {key:string;points:readonly MapPoint[];fill:string}[];mappedHighlights?:MappedHighlightSet|null;chains?:readonly {key:string;kind:string;points:readonly MapPoint[]}[];height:number;width:number;onReady?:()=>void;onMapLayout?:()=>void;onImageryReady?:()=>void;interactive?:boolean;cameraLocked?:boolean;lockedTargetAxis?:boolean;labels?:readonly MapLabel[];position?:MapPoint|null;previewOrigin?:MapPoint|null;target?:MapPoint|null;onTarget?:(point:MapPoint)=>void;onControls?:(controls:NativeSatelliteControls|null)=>void;flyover?:FlyoverBinding;onFlyoverControls?:(controls:FlyoverControls|null)=>void}){
 // Official installed SDK imagery only. No snapshots, downloaded tiles or custom imagery cache.
 // eslint-disable-next-line @typescript-eslint/no-require-imports
 const sdk=useMemo(()=>require('react-native-maps') as typeof import('react-native-maps'),[]),MapView=sdk.default,Polyline=sdk.Polyline,Polygon=sdk.Polygon,Marker=sdk.Marker;
 const [axis,setAxis]=useState<{tee:ScreenPoint;green:ScreenPoint}|null>(null);
 const [mapReady,setMapReady]=useState(false),[imageryReady,setImageryReady]=useState(false),[dragging,setDragging]=useState(false),[targetAnchor,setTargetAnchor]=useState<ScreenPoint|null>(null);
 const dragState=useRef({onTarget,width,height,target,anchor:targetAnchor});
 useEffect(()=>{dragState.current={onTarget,width,height,target,anchor:targetAnchor};},[onTarget,width,height,target,targetAnchor]);
 const [responder,setResponder]=useState<ReturnType<typeof PanResponder.create>|null>(null);
 const drag=useRef<ReturnType<typeof createTargetDrag>|null>(null);
 const view=useRef<(MapPort&{pointForCoordinate?:(p:MapPoint)=>Promise<ScreenPoint>;coordinateForPoint?:(p:ScreenPoint)=>Promise<MapPoint>})|null>(null),projection=useMemo(()=>createProjectionClock(),[]),[anchors,setAnchors]=useState<AnchoredCallout[]>([]),{fontScale}=useWindowDimensions();
 const bindMap=useCallback((instance:typeof view.current)=>{view.current=instance;},[]);
 const targetSequence=useRef(0),targetCameraMoving=useRef(false);
 const beginMotion=useCallback(()=>{setAxis(null);targetCameraMoving.current=true;targetSequence.current++;projection.begin();setAnchors(old=>old.length?[]:old);setTargetAnchor(null);},[projection]);
 const readMap=useCallback(()=>view.current,[]);
 const {playing:flightPlaying,playingRef:flightPlayingRef,skip:skipFlyover}=useNativeHoleFlyover({binding:flyover,fit:camera,ready:mapReady&&imageryReady&&width>=100&&height>=100&&!dragging,
  read:readMap,onControls:onFlyoverControls,onMotion:beginMotion});
 const invalidateTarget=useCallback(()=>{targetSequence.current++;},[]);
 const projectTarget=useCallback(async()=>{const seq=++targetSequence.current,port=view.current,t=dragState.current.target;if(drag.current?.active()||targetCameraMoving.current)return;if(!t||!port?.pointForCoordinate){setTargetAnchor(null);return;}try{const p=await port.pointForCoordinate(t);if(seq===targetSequence.current&&!drag.current?.active()&&[p.x,p.y].every(Number.isFinite))setTargetAnchor(p);}catch{setTargetAnchor(null);}},[]);
 useEffect(()=>{let active=true;const controller=createTargetDrag({coordinate:p=>{const port=view.current;if(!port?.coordinateForPoint)return Promise.reject(Error('Map projection unavailable'));return port.coordinateForPoint(p);},choose:p=>dragState.current.onTarget?.(p),lock:value=>{targetSequence.current++;setDragging(value);if(!value)void projectTarget();},size:()=>dragState.current});drag.current=controller;
  const gesture=PanResponder.create({onStartShouldSetPanResponder:()=>!!dragState.current.anchor,onMoveShouldSetPanResponder:()=>!!dragState.current.anchor,onPanResponderGrant:()=>{const p=dragState.current.anchor;if(p)drag.current?.begin(p);},onPanResponderMove:(_event,g)=>{void drag.current?.move(g.dx,g.dy);},onPanResponderRelease:()=>drag.current?.end(),onPanResponderTerminate:()=>drag.current?.end(),onPanResponderTerminationRequest:()=>false,onShouldBlockNativeResponder:()=>true});void Promise.resolve().then(()=>{if(active)setResponder(gesture);});
  return()=>{active=false;controller.end();invalidateTarget();drag.current=null;};
 },[projectTarget,invalidateTarget]);
 useEffect(()=>{if(!lockedTargetAxis)void projectTarget();},[target,projectTarget,mapReady,lockedTargetAxis]);
 const updateCallouts=useCallback(async()=>{const seq=projection.start();if(seq===null)return;const port=view.current;if(!port?.pointForCoordinate||!labels.length){setAnchors(old=>old.length?[]:old);return;}try{const scale=Math.min(1.3,Math.max(1,fontScale));const points=await Promise.all(labels.filter(label=>yardageRows(label).length).slice(0,8).map(async label=>({key:label.key,point:await port.pointForCoordinate!(label.point),...yardageCardSize(label,scale)})));if(view.current===port&&projection.accept(seq))setAnchors(old=>stableCallouts(old,placeCallouts(points,width,height).map(a=>({...a,coordinate:{...labels.find(label=>label.key===a.key)!.point}}))) as AnchoredCallout[]);}catch{if(projection.accept(seq))setAnchors(old=>old.length?[]:old);}},[labels,width,height,fontScale,projection]);
 const sync=useRef<ReturnType<typeof createMeasuredCameraSync>|null>(null);
 useEffect(()=>{if(!sync.current)sync.current=createMeasuredCameraSync(()=>view.current);if(mapReady&&!flightPlayingRef.current){sync.current.ready();if(sync.current.apply(camera,width,height))beginMotion();}},[camera,mapReady,width,height,beginMotion,flightPlayingRef,flightPlaying]);
 useEffect(()=>{const controls=createMapControls(()=>view.current,camera);onControls?.({
  fit(){skipFlyover();controls.fit();},center(point){skipFlyover();controls.center(point);},
  zoom(delta){skipFlyover();return controls.zoom(delta);},
 });return()=>{onControls?.(null);};},[camera,onControls,skipFlyover]);
 useEffect(()=>{void updateCallouts();return()=>{projection.invalidate();};},[updateCallouts,projection]);
 const tee=lockedTargetAxis?shot?.start:undefined,green=lockedTargetAxis?shot?.green:undefined;
 const axisRequest=useRef(0);
 const projectAxis=useCallback(async()=>{
  const port=view.current,ticket=++axisRequest.current;
  if(!tee||!green||!port?.pointForCoordinate)return;
  try {
   const [a,b]=await Promise.all([port.pointForCoordinate(tee),port.pointForCoordinate(green)]);
   if(ticket===axisRequest.current&&view.current===port&&[a.x,a.y,b.x,b.y].every(Number.isFinite))setAxis({tee:a,green:b});
  } catch { /* A map region change will retry projection. */ }
 },[tee,green]);
 useEffect(()=>{if(mapReady)void projectAxis();return()=>{axisRequest.current++;};},[projectAxis,mapReady,width,height]);
 const cameraGestures=interactive&&!cameraLocked&&!dragging&&!flightPlaying;
 const visibleAnchors=anchors.filter(a=>{const p=labels.find(label=>label.key===a.key)?.point;return p&&p.latitude===a.coordinate?.latitude&&p.longitude===a.coordinate?.longitude;});
 return <View style={{width,height}}><MapView ref={bindMap} provider={sdk.PROVIDER_GOOGLE} mapType="satellite" initialCamera={camera} style={{width,height}} onPress={event=>{if(flightPlayingRef.current){skipFlyover();return;}if(interactive&&event.nativeEvent.action!=='marker-press'&&validTouchPoint(event.nativeEvent.coordinate))onTarget?.(event.nativeEvent.coordinate);}} onMapReady={()=>{setMapReady(true);onReady();void updateCallouts();}} onLayout={onMapLayout} onMapLoaded={()=>{setImageryReady(true);onImageryReady?.();}} onPanDrag={cameraLocked||flightPlaying?undefined:beginMotion} onRegionChange={()=>{if(!flightPlayingRef.current)beginMotion();}} onRegionChangeComplete={()=>{if(flightPlayingRef.current)return;targetCameraMoving.current=false;projection.settle();void updateCallouts();void projectTarget();void projectAxis();}}
  showsUserLocation={false} showsMyLocationButton={false} showsCompass={interactive&&!cameraLocked&&!flightPlaying} showsScale={interactive&&!flightPlaying} toolbarEnabled={false}
  pitchEnabled={false} rotateEnabled={cameraGestures} scrollEnabled={cameraGestures}
  zoomEnabled={cameraGestures} zoomTapEnabled={cameraGestures} zoomControlEnabled={cameraGestures} mapPadding={{top:12,left:12,right:12,bottom:12}}>
  {!flightPlaying&&focusRings?.map((ring,index)=><Polygon key={index} coordinates={[
    {latitude:camera.center.latitude-.03,longitude:camera.center.longitude-.03},
    {latitude:camera.center.latitude-.03,longitude:camera.center.longitude+.03},
    {latitude:camera.center.latitude+.03,longitude:camera.center.longitude+.03},
    {latitude:camera.center.latitude+.03,longitude:camera.center.longitude-.03},
  ]} holes={[[...ring].reverse()]} fillColor={index===0?"#FBF8F0F0":"#FBF8F045"} strokeWidth={0}/>)}
  {!flightPlaying&&mappedHighlights&&<MappedSurfaceHighlight source={mappedHighlights}/>}
  {!flightPlaying&&polygons.map(p=><Polygon key={p.key} coordinates={[...p.points]} strokeWidth={1} strokeColor="#F9F5DFB0" fillColor={p.fill}/>)}
  {!flightPlaying&&chains.filter(chain=>chain.kind==='PlayingPath').map(chain=><React.Fragment key={chain.key}>
    <Polyline coordinates={[...chain.points]} strokeColor="#16392F" strokeWidth={4}/>
    <Polyline coordinates={[...chain.points]} strokeColor="#FFFDF4" strokeWidth={2}/>
  </React.Fragment>)}
  {!flightPlaying&&chains.filter(chain=>chain.kind!=='PlayingPath').map(c=><Polyline key={c.key} coordinates={c.points.map(p=>({...p}))} strokeWidth={1} strokeColor={c.kind==='WaterTrace'?'#9AD8FF70':c.kind==='BunkerTrace'?'#FFF0B070':'#EDFAEC60'}/>)}
  {!flightPlaying&&shot&&[...[{key:'shot-start',a:shot.start,b:shot.target,yards:shot.toTargetYards}],...(shot.green?[{key:'shot-green',a:shot.target,b:shot.green,yards:shot.toGreenYards}]:[])].map(leg=><React.Fragment key={leg.key}><Polyline coordinates={[leg.a,leg.b]} strokeColor="#16392F" strokeWidth={2.5}/><Polyline coordinates={[leg.a,leg.b]} strokeColor="#FFFDF4" strokeWidth={1.15}/>{leg.yards!==null&&<Marker coordinate={{latitude:(leg.a.latitude+leg.b.latitude)/2,longitude:(leg.a.longitude+leg.b.longitude)/2}} anchor={{x:.5,y:.5}} tracksViewChanges><View accessible accessibilityLabel={(shot.approximate?'Approximately ':'')+Math.round(leg.yards)+' yards'} style={{padding:3}}>{[[0,-1],[-1,0],[1,0],[0,1]].map(([x,y],i)=><Text key={i} accessible={false} maxFontSizeMultiplier={1.25} style={{position:'absolute',left:3+x,top:3+y,fontFamily:editorialFont,fontSize:14,lineHeight:18,fontWeight:'600',color:'#17352C'}}>{shot.approximate?'≈':''}{Math.round(leg.yards!)} yd</Text>)}<Text accessible={false} maxFontSizeMultiplier={1.25} style={{fontFamily:editorialFont,fontSize:14,lineHeight:18,fontWeight:'600',color:'#FFFFFF'}}>{shot.approximate?'≈':''}{Math.round(leg.yards)} yd</Text></View></Marker>}</React.Fragment>)}
  {!flightPlaying&&landmarks.map(landmark=><Marker key={landmark.key} coordinate={landmark.point}
   accessibilityLabel={landmark.label} anchor={{x:.5,y:1}} tracksViewChanges={false}>
   <View style={{alignItems:'center'}}>
    <Text style={{backgroundColor:'#153F35',color:'#FFFDF4',fontSize:11,fontWeight:'700',padding:4,borderRadius:4}}>{landmark.label}</Text>
    <View style={{width:7,height:7,borderRadius:4,borderWidth:1,borderColor:'#153F35',backgroundColor:'#FFFDF4'}}/>
   </View>
  </Marker>)}
  {!flightPlaying&&!lockedTargetAxis&&target&&onTarget&&<Marker key="touch-target-marker" coordinate={{...target}} draggable={interactive} anchor={{x:.5,y:.5}} onDragStart={()=>{targetSequence.current++;setDragging(true);}} accessibilityLabel="Selected touch target; drag to reposition" onDrag={event=>{if(validTouchPoint(event.nativeEvent.coordinate))onTarget(event.nativeEvent.coordinate);}} onDragEnd={event=>{setDragging(false);projection.settle();if(validTouchPoint(event.nativeEvent.coordinate))onTarget(event.nativeEvent.coordinate);else void updateCallouts();}}><View style={{width:44,height:44,alignItems:'center',justifyContent:'center'}}><View style={{width:20,height:20,borderRadius:10,borderWidth:1.5,borderColor:'#C5A568',backgroundColor:'#F8F5ED',alignItems:'center',justifyContent:'center'}}><View style={{width:4,height:4,borderRadius:2,backgroundColor:'#123D32'}}/></View></View></Marker>}
  {!flightPlaying&&!position&&previewOrigin&&<Marker key="preview-origin" coordinate={previewOrigin} anchor={{x:.5,y:.5}}
    accessibilityLabel="Approximate tee position" title="Approximate tee position" tracksViewChanges={false}>
    <View style={{width:18,height:18,borderRadius:9,backgroundColor:'#FFFDF4',borderColor:'#16392F',borderWidth:3}}/>
  </Marker>}
  {!flightPlaying&&position&&<Marker key="golfer" coordinate={{...position}} anchor={{x:.5,y:.5}} title="Your GPS position" accessibilityLabel="Your GPS position"><View style={{width:18,height:18,borderRadius:9,backgroundColor:'#2779D6',borderColor:'#FFFFFF',borderWidth:3}}/></Marker>}
 </MapView>
 {!flightPlaying&&axis&&tee&&green&&target&&onTarget&&<LockedTargetTrack width={width} height={height} axis={axis} tee={tee} green={green} target={target} onTarget={onTarget}/>}
 {!flightPlaying&&!lockedTargetAxis&&targetAnchor&&target&&onTarget&&<View {...(responder?.panHandlers??{})} accessibilityLabel="Move shot target" style={{position:'absolute',left:targetAnchor.x-26,top:targetAnchor.y-26,width:52,height:52,backgroundColor:'transparent'}}/>}
 {!flightPlaying&&!!visibleAnchors.length&&<View pointerEvents="none" style={{position:'absolute',top:0,left:0,width,height}}><Svg width={width} height={height} style={{position:'absolute'}}>{visibleAnchors.map(a=><React.Fragment key={a.key}><Line x1={a.point.x} y1={a.point.y} x2={a.leader.x} y2={a.leader.y} stroke="#FAF4DD" strokeWidth={1.5}/><Circle cx={a.point.x} cy={a.point.y} r={3} fill="#FFFBEF"/></React.Fragment>)}</Svg>{visibleAnchors.map(a=>{const label=labels.find(l=>l.key===a.key);return label?<View key={a.key} accessibilityLabel={label.label} style={{position:'absolute',left:a.box.x,top:a.box.y,width:a.box.width}}><CompactYardageCard label={label}/></View>:null;})}</View>}
 {flightPlaying&&flyover?.approximate&&<View pointerEvents="none" style={{position:'absolute',top:8,left:8,maxWidth:Math.max(80,width-88),padding:8,borderRadius:8,backgroundColor:'#123D32'}}>
  <Text style={{color:'#FFFDF4',fontSize:12,fontWeight:'600'}}>Approximate flyover</Text>
 </View>}
 {flightPlaying&&<Pressable testID="hole-flyover-skip" accessibilityRole="button" accessibilityLabel="Skip hole flyover" onPress={skipFlyover}
   style={{position:'absolute',top:8,right:8,minHeight:44,minWidth:64,paddingHorizontal:12,borderRadius:12,backgroundColor:'#123D32',alignItems:'center',justifyContent:'center'}}>
   <Text style={{color:'#FFFDF4',fontSize:14,fontWeight:'700'}}>Skip</Text>
  </Pressable>}
 </View>;
}
