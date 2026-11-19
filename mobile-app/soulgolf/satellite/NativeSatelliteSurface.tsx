import React,{useEffect,useMemo,useRef} from 'react';
import {View,Text} from 'react-native';
import type {MapPoint,SatelliteCamera} from './model';
import {createMapControls,type SatelliteControls,type MapPort} from './mapControls';
import {editorialFont} from '../canonical/src/components/ui';
import {golfPremium as p} from './premiumTheme';
export type MapLabel={key:string;point:MapPoint;label:string;yards?:number;rows?:readonly {label:string;yards?:number}[]};
export function NativeSatelliteSurface({camera,chains=[],height,width,onReady=()=>{},onMapLayout=()=>{},interactive=true,labels=[],position=null,onControls}:{camera:SatelliteCamera;chains?:readonly {key:string;kind:string;points:readonly MapPoint[]}[];height:number;width:number;onReady?:()=>void;onMapLayout?:()=>void;interactive?:boolean;labels?:readonly MapLabel[];position?:MapPoint|null;onControls?:(controls:SatelliteControls|null)=>void}){
 // Uses the existing installed official SDK. Never snapshots, downloads or exports imagery.
 // eslint-disable-next-line @typescript-eslint/no-require-imports
 const sdk=useMemo(()=>require('react-native-maps') as typeof import('react-native-maps'),[]),MapView=sdk.default,Polyline=sdk.Polyline,Marker=sdk.Marker;
 const view=useRef<MapPort|null>(null);
 useEffect(()=>{onControls?.(createMapControls(()=>view.current,camera));return()=>{onControls?.(null);};},[camera,onControls]);
 return <MapView ref={instance=>{view.current=instance;}} provider={sdk.PROVIDER_GOOGLE} mapType="satellite" initialCamera={camera} style={{width,height}} onMapReady={onReady} onLayout={onMapLayout}
  showsUserLocation={false} showsMyLocationButton={false} showsCompass={interactive} showsScale={interactive} toolbarEnabled={false}
  pitchEnabled={false} rotateEnabled={interactive} scrollEnabled={interactive} zoomEnabled={interactive} mapPadding={{top:12,left:12,right:12,bottom:12}}>
  {chains.map(c=><Polyline key={c.key} coordinates={c.points.map(p=>({...p}))} strokeWidth={2} strokeColor={c.kind==='WaterTrace'?'#9AD8FF':c.kind==='BunkerTrace'?'#FFF0B0':'#EDFAEC'}/>)}
  {labels.map(label=><Marker key={label.key} coordinate={{...label.point}} anchor={{x:0.5,y:1}} accessibilityLabel={label.label}><View style={{alignItems:'center'}}><View style={{minWidth:90,backgroundColor:p.surface,borderColor:p.goldBorder,borderWidth:1.5,borderRadius:12,overflow:'hidden'}}><Text style={{backgroundColor:p.forest,color:p.surface,fontFamily:editorialFont,fontSize:16,fontWeight:'700',paddingHorizontal:9,paddingVertical:4,textAlign:'center'}}>{label.label}</Text>{(label.rows??(label.yards===undefined?[]:[{label:'To',yards:label.yards}])).map((row,i)=><View key={row.label} style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12,paddingHorizontal:10,paddingVertical:3,backgroundColor:i===1?'#E6EDCD':p.surface}}><Text style={{fontFamily:editorialFont,color:p.forest,fontSize:14}}>{row.label}</Text><Text style={{fontFamily:editorialFont,color:p.forest,fontWeight:'700',fontSize:22}}>{row.yards===undefined?'—':Math.round(row.yards)}</Text></View>)}</View><View style={{width:2,height:9,backgroundColor:p.surface}}/><View style={{width:5,height:5,borderRadius:3,backgroundColor:p.surface}}/></View></Marker>)}
  {position&&<Marker key="golfer" coordinate={{...position}} title="Your GPS position" accessibilityLabel="Your GPS position"><View style={{width:18,height:18,borderRadius:9,backgroundColor:'#2779D6',borderColor:'#FFFFFF',borderWidth:3}}/></Marker>}
 </MapView>;
}
