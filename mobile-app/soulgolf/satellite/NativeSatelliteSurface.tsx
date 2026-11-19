import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {View,Text,useWindowDimensions} from 'react-native';
import Svg,{Circle,Line} from 'react-native-svg';
import {MappedSurfaceHighlight} from './MappedSurfaceHighlight';
import type {MappedHighlightSet} from './mappedHighlights';
import type {MapPoint,SatelliteCamera} from './model';
import {createMeasuredCameraSync} from './cameraSync';
import {createMapControls,type SatelliteControls,type MapPort} from './mapControls';
import {placeCallouts,stableCallouts,type ScreenPoint} from './calloutLayout';
import {editorialFont} from '../canonical/src/components/ui';
import {golfPremium as p} from './premiumTheme';
export type MapLabel={variant?:'position';key:string;point:MapPoint;label:string;yards?:number;rows?:readonly {label:string;yards?:number}[]};
const noLabels:MapLabel[]=[];
const rows=(label:MapLabel)=>label.rows??(label.yards===undefined?[]:[{label:'To',yards:label.yards}]);
function Label({label}:{label:MapLabel}){if(label.variant==='position')return <View style={{backgroundColor:p.surface,borderColor:p.goldBorder,borderWidth:1,borderRadius:12,paddingHorizontal:9,paddingVertical:4,alignItems:'center'}}><Text maxFontSizeMultiplier={1.3} style={{fontFamily:editorialFont,color:p.forest,fontSize:14,fontWeight:'700'}}>You</Text><Text maxFontSizeMultiplier={1.3} style={{fontFamily:editorialFont,color:p.forest,fontSize:22,fontWeight:'700'}}>{Math.round(label.yards!)} <Text style={{fontSize:12}}>yd</Text></Text></View>;return <View style={{backgroundColor:p.surface,borderColor:p.goldBorder,borderWidth:1,borderRadius:10,overflow:'hidden'}}><Text maxFontSizeMultiplier={1.3} style={{backgroundColor:p.forest,color:p.surface,fontFamily:editorialFont,fontSize:14,fontWeight:'700',paddingHorizontal:7,paddingVertical:3,textAlign:'center'}}>{label.label}</Text>{rows(label).map((row,i)=><View key={row.label} style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:7,paddingHorizontal:8,paddingVertical:1,backgroundColor:i===1?'#E6EDCD':p.surface}}><Text maxFontSizeMultiplier={1.3} style={{fontFamily:editorialFont,color:p.forest,fontSize:12}}>{row.label}</Text><Text maxFontSizeMultiplier={1.3} style={{fontFamily:editorialFont,color:p.forest,fontWeight:'700',fontSize:20}}>{row.yards===undefined?'—':Math.round(row.yards)}</Text></View>)}</View>;}
export function NativeSatelliteSurface({camera,chains=[],mappedHighlights=null,height,width,onReady=()=>{},onMapLayout=()=>{},interactive=true,labels=noLabels,position=null,onControls}:{camera:SatelliteCamera;mappedHighlights?:MappedHighlightSet|null;chains?:readonly {key:string;kind:string;points:readonly MapPoint[]}[];height:number;width:number;onReady?:()=>void;onMapLayout?:()=>void;interactive?:boolean;labels?:readonly MapLabel[];position?:MapPoint|null;onControls?:(controls:SatelliteControls|null)=>void}){
 // Official installed SDK imagery only. No snapshots, downloaded tiles or custom imagery cache.
 // eslint-disable-next-line @typescript-eslint/no-require-imports
 const sdk=useMemo(()=>require('react-native-maps') as typeof import('react-native-maps'),[]),MapView=sdk.default,Polyline=sdk.Polyline,Marker=sdk.Marker;
 const [mapReady,setMapReady]=useState(false);
 const view=useRef<(MapPort&{pointForCoordinate?:(p:MapPoint)=>Promise<ScreenPoint>})|null>(null),revision=useRef(0),[anchors,setAnchors]=useState<ReturnType<typeof placeCallouts>>([]),{fontScale}=useWindowDimensions();
 const updateCallouts=useCallback(async()=>{const port=view.current,seq=++revision.current;if(!port?.pointForCoordinate||!labels.length){setAnchors(old=>old.length?[]:old);return;}try{const scale=Math.min(1.3,Math.max(1,fontScale));const points=await Promise.all(labels.slice(0,12).map(async label=>({key:label.key,point:await port.pointForCoordinate!(label.point),width:98*scale,height:(24+rows(label).length*24)*scale})));if(view.current===port&&seq===revision.current)setAnchors(old=>stableCallouts(old,placeCallouts(points,width,height)) as ReturnType<typeof placeCallouts>);}catch{if(seq===revision.current)setAnchors(old=>old.length?[]:old);}},[labels,width,height,fontScale]);
 const sync=useRef<ReturnType<typeof createMeasuredCameraSync>|null>(null);
 useEffect(()=>{if(!sync.current)sync.current=createMeasuredCameraSync(()=>view.current);if(mapReady){sync.current.ready();sync.current.apply(camera,width,height);}},[camera,mapReady,width,height]);
 useEffect(()=>{onControls?.(createMapControls(()=>view.current,camera));return()=>{onControls?.(null);};},[camera,onControls]);
 useEffect(()=>{const pending=revision;void updateCallouts();return()=>{pending.current++;};},[updateCallouts]);
 return <View style={{width,height}}><MapView ref={instance=>{view.current=instance;}} provider={sdk.PROVIDER_GOOGLE} mapType="satellite" initialCamera={camera} style={{width,height}} onMapReady={()=>{setMapReady(true);onReady();void updateCallouts();}} onLayout={onMapLayout} onRegionChangeComplete={()=>{void updateCallouts();}}
  showsUserLocation={false} showsMyLocationButton={false} showsCompass={interactive} showsScale={interactive} toolbarEnabled={false}
  pitchEnabled={false} rotateEnabled={interactive} scrollEnabled={interactive} zoomEnabled={interactive} mapPadding={{top:12,left:12,right:12,bottom:12}}>
  {mappedHighlights&&<MappedSurfaceHighlight source={mappedHighlights}/>}
  {chains.map(c=><Polyline key={c.key} coordinates={c.points.map(p=>({...p}))} strokeWidth={1} strokeColor={c.kind==='WaterTrace'?'#9AD8FF70':c.kind==='BunkerTrace'?'#FFF0B070':'#EDFAEC60'}/>)}
  {!anchors.length&&labels.map(label=><Marker key={label.key} coordinate={{...label.point}} anchor={{x:.5,y:1}} accessibilityLabel={label.label}><View style={{minWidth:98}}><Label label={label}/></View></Marker>)}
  {position&&<Marker key="golfer" coordinate={{...position}} title="Your GPS position" accessibilityLabel="Your GPS position"><View style={{width:18,height:18,borderRadius:9,backgroundColor:'#2779D6',borderColor:'#FFFFFF',borderWidth:3}}/></Marker>}
 </MapView>
 {!!anchors.length&&<View pointerEvents="none" style={{position:'absolute',top:0,left:0,width,height}}><Svg width={width} height={height} style={{position:'absolute'}}>{anchors.map(a=><React.Fragment key={a.key}><Line x1={a.point.x} y1={a.point.y} x2={a.leader.x} y2={a.leader.y} stroke="#FAF4DD" strokeWidth={1.5}/><Circle cx={a.point.x} cy={a.point.y} r={3} fill="#FFFBEF"/></React.Fragment>)}</Svg>{anchors.map(a=>{const label=labels.find(l=>l.key===a.key);return label?<View key={a.key} accessibilityLabel={label.label} style={{position:'absolute',left:a.box.x,top:a.box.y,width:a.box.width}}><Label label={label}/></View>:null;})}</View>}
 </View>;
}
