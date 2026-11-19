import React,{useMemo} from 'react';
import {View,Text} from 'react-native';
import type {MapPoint,SatelliteCamera} from './model';
export type MapLabel={key:string;point:MapPoint;label:string;yards?:number};
export function NativeSatelliteSurface({camera,chains=[],height,width,onReady=()=>{},onMapLayout=()=>{},interactive=true,labels=[],position=null}:{camera:SatelliteCamera;chains?:readonly {key:string;kind:string;points:readonly MapPoint[]}[];height:number;width:number;onReady?:()=>void;onMapLayout?:()=>void;interactive?:boolean;labels?:readonly MapLabel[];position?:MapPoint|null}){
 // Uses the existing installed official SDK. Never snapshots, downloads or exports imagery.
 // eslint-disable-next-line @typescript-eslint/no-require-imports
 const sdk=useMemo(()=>require('react-native-maps') as typeof import('react-native-maps'),[]),MapView=sdk.default,Polyline=sdk.Polyline,Marker=sdk.Marker;
 return <MapView provider={sdk.PROVIDER_GOOGLE} mapType="satellite" initialCamera={camera} style={{width,height}} onMapReady={onReady} onLayout={onMapLayout}
  showsUserLocation={false} showsMyLocationButton={false} showsCompass={interactive} showsScale={interactive} toolbarEnabled={false}
  pitchEnabled={false} rotateEnabled={interactive} scrollEnabled={interactive} zoomEnabled={interactive} mapPadding={{top:12,left:12,right:12,bottom:12}}>
  {chains.map(c=><Polyline key={c.key} coordinates={c.points.map(p=>({...p}))} strokeWidth={2} strokeColor={c.kind==='WaterTrace'?'#9AD8FF':c.kind==='BunkerTrace'?'#FFF0B0':'#EDFAEC'}/>)}
  {labels.map(label=><Marker key={label.key} coordinate={{...label.point}} anchor={{x:0.5,y:1}} accessibilityLabel={label.label+(label.yards===undefined?'':' '+Math.round(label.yards)+' yards')}><View style={{backgroundColor:'#123C35',borderColor:'#FFFDF6',borderWidth:2,borderRadius:10,paddingHorizontal:9,paddingVertical:5}}><Text style={{color:'#FFFDF6',fontSize:11,fontWeight:'700'}}>{label.label}</Text>{label.yards!==undefined&&<Text style={{color:'#FFFDF6',fontSize:22,fontWeight:'800',textAlign:'center'}}>{Math.round(label.yards)}</Text>}</View></Marker>)}
  {position&&<Marker key="golfer" coordinate={{...position}} title="Your GPS position" accessibilityLabel="Your GPS position"><View style={{width:18,height:18,borderRadius:9,backgroundColor:'#2779D6',borderColor:'#FFFFFF',borderWidth:3}}/></Marker>}
 </MapView>;
}
