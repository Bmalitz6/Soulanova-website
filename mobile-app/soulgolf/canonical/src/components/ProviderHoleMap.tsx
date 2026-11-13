// Native renderer for already-reviewed normalized hole geometry. No client/storage/GPS ownership.
import React,{useMemo,useState} from 'react';
import {View,Text,Pressable} from 'react-native';
import Svg,{Circle,Line,Path} from 'react-native-svg';
import type {Coordinate,Club,Fix,Hole,Unit} from '../domain/types';
import {fitCamera,project,unproject,zoomCamera,panCamera} from '../domain/mapProjection';
import {mapCoordinates,selectMapTarget,tappedDistance} from '../domain/holeGeometry';
import type {HoleMapData,MapTarget} from '../domain/holeGeometry';
import {providerMapData} from '../domain/providerMap';
import {fixIssue,inUnit,recommend,validCoordinate} from '../domain/golf';
import {Button,colors,Note,s} from './ui';
import {StatusPanel} from './HostPresentation';
export type ReferenceMarker={coordinate:Coordinate;label:string};
export type ProviderHoleMapProps={courseId:string;fetchedAt:number;hole:Hole;source:string;license:string;fix:Fix|null;now:number;unit:Unit;clubs:Club[];expiresAt:number;referenceMarkers?:ReferenceMarker[];demo?:boolean};
export function ProviderVector({courseId,fetchedAt,hole,source,license,fix,now,unit,clubs,expiresAt,referenceMarkers=[],demo=false}:ProviderHoleMapProps){
 const[width,setWidth]=useState(0);
 const data=useMemo(()=>providerMapData(courseId,hole,source,license,fetchedAt),[courseId,hole,source,license,fetchedAt]);
 const fittedCamera=useMemo(()=>width&&data?fitCamera(mapCoordinates(data),width,240,24):null,[width,data]);
 const[cameraState,setCameraState]=useState<{data:HoleMapData|null;width:number;value:ReturnType<typeof fitCamera>}|null>(null);
 const[targetState,setTargetState]=useState<{data:HoleMapData|null;width:number;value:MapTarget|null}|null>(null);
 // Derive reset on source/layout change; state updates happen only in touch/layout events.
 const camera=cameraState?.data===data&&cameraState.width===width?cameraState.value:fittedCamera;
 const target=targetState?.data===data&&targetState.width===width?targetState.value:null;
 const setCamera=(value:ReturnType<typeof fitCamera>)=>setCameraState({data,width,value});
 const setTarget=(value:MapTarget|null)=>setTargetState({data,width,value});
 const ready=data!==null;
 if(!Number.isFinite(now)||!Number.isFinite(fetchedAt)||fetchedAt<0||fetchedAt>now||!Number.isFinite(expiresAt)||expiresAt<=now||expiresAt<=fetchedAt)return <StatusPanel title="Course data expired" detail="No automatic refresh or paid request. Targets and yardages disabled."/>;
 if(!ready||!data)return <StatusPanel title="Hole map unavailable" detail="No approved georeferenced hole geometry is available. Imagery and target yardages are not fabricated."/>;
 const distance=tappedDistance(fix,target,data,now),club=distance!==null?recommend(clubs,distance/.9144):null;
 const point=target&&camera?project(camera,target):null;const player=fix&&!fixIssue(fix,now)&&camera?project(camera,fix):null;
 const path=(coords:number[][])=>coords.map((p,i)=>{const q=project(camera!,{longitude:p[0],latitude:p[1]});return`${i?'L':'M'}${q.x} ${q.y}`;}).join(' ');
 return <View style={{gap:8}}><Note>{demo?'DEMO synthetic vector map · simulated GPS only.':'Reviewed source vector geometry · imagery unavailable · survey accuracy not assumed.'}</Note><View testID="provider-vector-viewport" onLayout={e=>setWidth(e.nativeEvent.layout.width)} style={{height:240,width:'100%',backgroundColor:colors.mist,borderRadius:12,overflow:'hidden'}}>{camera&&<><Svg pointerEvents="none" width={width} height={240} viewBox={`0 0 ${width} 240`}>{[...hole.features].sort((a,b)=>Number(/green|tee/.test(a.properties.kind))-Number(/green|tee/.test(b.properties.kind))).map((f,i)=>{const color=/green/.test(f.properties.kind)?colors.forest:/bunker/.test(f.properties.kind)?colors.gold:/water/.test(f.properties.kind)?'#83B6C8':'#91AD85';if(f.geometry.type==='Point'){const p=project(camera,{longitude:f.geometry.coordinates[0],latitude:f.geometry.coordinates[1]});return <Circle key={i} cx={p.x} cy={p.y} r={5} fill={color}/>;}const rings=f.geometry.type==='Polygon'?f.geometry.coordinates:[f.geometry.coordinates];return <Path key={i} d={rings.map(r=>path(r)+(f.geometry.type==='Polygon'?' Z':'')).join(' ')} fill={f.geometry.type==='Polygon'?color:'none'} fillRule="evenodd" stroke={colors.forest} strokeWidth={1.5}/>;})}{referenceMarkers.filter(m=>validCoordinate(m.coordinate)).map((m,i)=>{const p=project(camera,m.coordinate);return <Circle key={'reference-'+i} cx={p.x} cy={p.y} r={4} fill={i===0?'#C2A46A':'#FFFFFF'} stroke={colors.forest} strokeWidth={2}/>;})}{player&&point&&<Line x1={player.x} y1={player.y} x2={point.x} y2={point.y} stroke={colors.forest} strokeWidth={2}/ >}{player&&<Circle cx={player.x} cy={player.y} r={5} fill="#155ECC"/>}{point&&<Circle cx={point.x} cy={point.y} r={7} fill={colors.gold} stroke="white" strokeWidth={2}/>}</Svg><Pressable testID="provider-map-tap" accessibilityRole="button" accessibilityLabel="Tap provider map for straight-line distance" style={{position:'absolute',left:0,right:0,top:0,bottom:0}} onPress={e=>setTarget(selectMapTarget(data,unproject(camera,{x:e.nativeEvent.locationX,y:e.nativeEvent.locationY})))}/></>}</View><View style={s.row}><Button title="Zoom in" secondary onPress={()=>camera&&setCamera(zoomCamera(camera,camera.zoom+1))}/><Button title="Zoom out" secondary onPress={()=>camera&&setCamera(zoomCamera(camera,camera.zoom-1))}/><Button title="Pan left" secondary onPress={()=>camera&&setCamera(panCamera(camera,40,0))}/><Button title="Pan right" secondary onPress={()=>camera&&setCamera(panCamera(camera,-40,0))}/></View><Text testID="provider-target-distance" style={s.title}>{distance===null?'Target yardage unavailable':`${Math.round(inUnit(distance,unit))} ${unit}`}</Text><Note>{target?.label||'Tap a mapped feature or point.'} Straight-line GPS estimate; not walking/cart routing. ±20 m accuracy, 15 s freshness and 2 km distance safeguards apply.</Note>{distance!==null&&!club&&<Note>SET UP MY BAG · no saved carry distances available.</Note>}{referenceMarkers.length>0&&<Note>{referenceMarkers.map(m=>m.label).join(' · ')} · reference markers, not inferred green targets.</Note>}{club&&<Note>{club.club.name} · entered carry {club.club.carryYards} yd · estimate only</Note>}</View>;
}

// Stable integration name; legacy ProviderVector imports retain identical behavior.
export const ProviderHoleMap=ProviderVector;
