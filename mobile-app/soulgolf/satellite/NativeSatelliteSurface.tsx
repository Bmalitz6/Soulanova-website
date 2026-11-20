import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {View,useWindowDimensions} from 'react-native';
import Svg,{Circle,Line} from 'react-native-svg';
import {validTouchPoint} from '../touchTarget/model';
import {MappedSurfaceHighlight} from './MappedSurfaceHighlight';
import type {MappedHighlightSet} from './mappedHighlights';
import type {MapPoint,SatelliteCamera} from './model';
import {createProjectionClock} from './annotationProjection';
import {createMeasuredCameraSync} from './cameraSync';
import {createMapControls,type SatelliteControls,type MapPort} from './mapControls';
import {placeCallouts,stableCallouts,type ScreenPoint} from './calloutLayout';
import {CompactYardageCard,yardageCardSize,yardageRows} from './CompactYardageCard';
export type MapLabel={calculated?:boolean;variant?:'position';key:string;point:MapPoint;label:string;yards?:number;rows?:readonly {label:string;yards?:number}[]};
type AnchoredCallout=ReturnType<typeof placeCallouts>[number]&{coordinate:MapPoint};
const noLabels:MapLabel[]=[];
export function NativeSatelliteSurface({camera,chains=[],mappedHighlights=null,height,width,onReady=()=>{},onMapLayout=()=>{},interactive=true,labels=noLabels,position=null,target=null,onTarget,onControls}:{camera:SatelliteCamera;mappedHighlights?:MappedHighlightSet|null;chains?:readonly {key:string;kind:string;points:readonly MapPoint[]}[];height:number;width:number;onReady?:()=>void;onMapLayout?:()=>void;interactive?:boolean;labels?:readonly MapLabel[];position?:MapPoint|null;target?:MapPoint|null;onTarget?:(point:MapPoint)=>void;onControls?:(controls:SatelliteControls|null)=>void}){
 // Official installed SDK imagery only. No snapshots, downloaded tiles or custom imagery cache.
 // eslint-disable-next-line @typescript-eslint/no-require-imports
 const sdk=useMemo(()=>require('react-native-maps') as typeof import('react-native-maps'),[]),MapView=sdk.default,Polyline=sdk.Polyline,Marker=sdk.Marker;
 const [mapReady,setMapReady]=useState(false);
 const view=useRef<(MapPort&{pointForCoordinate?:(p:MapPoint)=>Promise<ScreenPoint>})|null>(null),projection=useMemo(()=>createProjectionClock(),[]),[anchors,setAnchors]=useState<AnchoredCallout[]>([]),{fontScale}=useWindowDimensions();
 const beginMotion=useCallback(()=>{projection.begin();setAnchors(old=>old.length?[]:old);},[projection]);
 const updateCallouts=useCallback(async()=>{const seq=projection.start();if(seq===null)return;const port=view.current;if(!port?.pointForCoordinate||!labels.length){setAnchors(old=>old.length?[]:old);return;}try{const scale=Math.min(1.3,Math.max(1,fontScale));const points=await Promise.all(labels.filter(label=>yardageRows(label).length).slice(0,8).map(async label=>({key:label.key,point:await port.pointForCoordinate!(label.point),...yardageCardSize(label,scale)})));if(view.current===port&&projection.accept(seq))setAnchors(old=>stableCallouts(old,placeCallouts(points,width,height).map(a=>({...a,coordinate:{...labels.find(label=>label.key===a.key)!.point}}))) as AnchoredCallout[]);}catch{if(projection.accept(seq))setAnchors(old=>old.length?[]:old);}},[labels,width,height,fontScale,projection]);
 const sync=useRef<ReturnType<typeof createMeasuredCameraSync>|null>(null);
 useEffect(()=>{if(!sync.current)sync.current=createMeasuredCameraSync(()=>view.current);if(mapReady){sync.current.ready();if(sync.current.apply(camera,width,height))beginMotion();}},[camera,mapReady,width,height,beginMotion]);
 useEffect(()=>{onControls?.(createMapControls(()=>view.current,camera));return()=>{onControls?.(null);};},[camera,onControls]);
 useEffect(()=>{void updateCallouts();return()=>{projection.invalidate();};},[updateCallouts,projection]);
 const visibleAnchors=anchors.filter(a=>{const p=labels.find(label=>label.key===a.key)?.point;return p&&p.latitude===a.coordinate?.latitude&&p.longitude===a.coordinate?.longitude;});
 return <View style={{width,height}}><MapView ref={instance=>{view.current=instance;}} provider={sdk.PROVIDER_GOOGLE} mapType="satellite" initialCamera={camera} style={{width,height}} onPress={event=>{if(interactive&&event.nativeEvent.action!=='marker-press'&&validTouchPoint(event.nativeEvent.coordinate))onTarget?.(event.nativeEvent.coordinate);}} onMapReady={()=>{setMapReady(true);onReady();void updateCallouts();}} onLayout={onMapLayout} onPanDrag={beginMotion} onRegionChange={beginMotion} onRegionChangeComplete={()=>{projection.settle();void updateCallouts();}}
  showsUserLocation={false} showsMyLocationButton={false} showsCompass={interactive} showsScale={interactive} toolbarEnabled={false}
  pitchEnabled={false} rotateEnabled={interactive} scrollEnabled={interactive} zoomEnabled={interactive} mapPadding={{top:12,left:12,right:12,bottom:12}}>
  {mappedHighlights&&<MappedSurfaceHighlight source={mappedHighlights}/>}
  {chains.map(c=><Polyline key={c.key} coordinates={c.points.map(p=>({...p}))} strokeWidth={1} strokeColor={c.kind==='WaterTrace'?'#9AD8FF70':c.kind==='BunkerTrace'?'#FFF0B070':'#EDFAEC60'}/>)}
  {target&&onTarget&&<Marker key="touch-target-marker" coordinate={{...target}} draggable anchor={{x:.5,y:.5}} onDragStart={beginMotion} accessibilityLabel="Selected touch target; drag to reposition" onDrag={event=>{if(validTouchPoint(event.nativeEvent.coordinate))onTarget(event.nativeEvent.coordinate);}} onDragEnd={event=>{projection.settle();if(validTouchPoint(event.nativeEvent.coordinate))onTarget(event.nativeEvent.coordinate);else void updateCallouts();}}><View style={{width:44,height:44,alignItems:'center',justifyContent:'center'}}><View style={{width:22,height:22,borderRadius:11,borderWidth:2,borderColor:'#FFF9E5',backgroundColor:'#AD8D4D'}}><View style={{position:'absolute',left:8,top:2,width:2,height:14,backgroundColor:'#143C33'}}/><View style={{position:'absolute',left:2,top:8,height:2,width:14,backgroundColor:'#143C33'}}/></View></View></Marker>}
  {position&&<Marker key="golfer" coordinate={{...position}} title="Your GPS position" accessibilityLabel="Your GPS position"><View style={{width:18,height:18,borderRadius:9,backgroundColor:'#2779D6',borderColor:'#FFFFFF',borderWidth:3}}/></Marker>}
 </MapView>
 {!!visibleAnchors.length&&<View pointerEvents="none" style={{position:'absolute',top:0,left:0,width,height}}><Svg width={width} height={height} style={{position:'absolute'}}>{visibleAnchors.map(a=><React.Fragment key={a.key}><Line x1={a.point.x} y1={a.point.y} x2={a.leader.x} y2={a.leader.y} stroke="#FAF4DD" strokeWidth={1.5}/><Circle cx={a.point.x} cy={a.point.y} r={3} fill="#FFFBEF"/></React.Fragment>)}</Svg>{visibleAnchors.map(a=>{const label=labels.find(l=>l.key===a.key);return label?<View key={a.key} accessibilityLabel={label.label} style={{position:'absolute',left:a.box.x,top:a.box.y,width:a.box.width}}><CompactYardageCard label={label}/></View>:null;})}</View>}
 </View>;
}
