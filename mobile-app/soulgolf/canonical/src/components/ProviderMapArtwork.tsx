// Presentation only: projected source polygons, clipped grass/water texture and explicit markers.
import React from 'react';
import Svg,{Circle,Line,Path,Rect} from 'react-native-svg';
import type {Camera,Point} from '../domain/mapProjection';
import {project} from '../domain/mapProjection';
import type {Hole,Coordinate} from '../domain/types';
import {MAP_FINISH,textureSegments} from '../domain/mapArtwork';
export function ProviderMapArtwork({camera,hole,player,target,preview,references,photographic=false}:{camera:Camera;hole:Hole;player:Point|null;target:Point|null;preview:boolean;references:Coordinate[];photographic?:boolean}){
 const path=(ring:Point[])=>ring.map((p,i)=>`${i?'L':'M'}${p.x} ${p.y}`).join(' ');
 const projected=(coords:number[][])=>coords.map(p=>project(camera,{longitude:p[0],latitude:p[1]}));
 return <Svg testID="provider-premium-artwork" pointerEvents="none" width={camera.width} height={camera.height} viewBox={`0 0 ${camera.width} ${camera.height}`}>
 {!photographic&&<Rect width={camera.width} height={camera.height} fill="#D9E0CA"/>}
 {!photographic&&Array.from({length:Math.ceil(camera.height/20)},(_,row)=>Array.from({length:Math.ceil(camera.width/18)},(_,column)=><Circle key={`rough-${row}-${column}`} cx={column*18+(row%2?9:0)} cy={row*20+7} r={.5} fill="#C4CEB5" stroke="#C4CEB5" strokeWidth={.3}/>))}
 {[...hole.features].sort((a,b)=>Number(/green|tee/.test(a.properties.kind))-Number(/green|tee/.test(b.properties.kind))).map((f,i)=>{
  const finish=MAP_FINISH[f.properties.kind as keyof typeof MAP_FINISH]??MAP_FINISH.hole;
  if(f.geometry.type==='Point'){const p=project(camera,{longitude:f.geometry.coordinates[0],latitude:f.geometry.coordinates[1]});return <Circle key={i} cx={p.x} cy={p.y} r={5} fill={finish.fill} stroke={finish.edge} strokeWidth={2}/>;}
  const polygon=f.geometry.type==='Polygon',rings=polygon?f.geometry.coordinates as number[][][]:[f.geometry.coordinates as number[][]],ps=rings.map(projected),d=ps.map(r=>path(r)+(polygon?' Z':'')).join(' ');
  const texture=!photographic&&polygon&&['fairway','green','water'].includes(f.properties.kind)?textureSegments(ps,camera.height,f.properties.kind==='water'?6:14):[];
  return <React.Fragment key={i}><Path testID={`provider-feature-${i}`} d={d} fill={polygon&&!photographic?finish.fill:'none'} fillRule="evenodd" stroke={finish.edge} strokeWidth={polygon?1.5:2}/>{texture.map((seg,j)=><Line key={j} x1={seg.a.x} y1={seg.a.y} x2={seg.b.x} y2={seg.b.y} stroke={f.properties.kind==='water'?'#B2D3D8':f.properties.kind==='green'?'#C5D899':'#84A86D'} strokeWidth={f.properties.kind==='water'?1:6}/>)}<Path d={d} fill="none" stroke={finish.edge} strokeWidth={.9}/></React.Fragment>;
 })}
 {references.map((coordinate,i)=>{const p=project(camera,coordinate);return <Rect key={'reference-'+i} x={p.x-4} y={p.y-4} width={8} height={8} rx={2} fill={i===0?'#C2A46A':'#FFFDF5'} stroke="#153F35" strokeWidth={1.5}/>;})}
 {player&&target&&<><Line x1={player.x} y1={player.y} x2={target.x} y2={target.y} stroke="#FFFDF5" strokeWidth={4}/><Line x1={player.x} y1={player.y} x2={target.x} y2={target.y} stroke="#153F35" strokeWidth={1.8}/></>}
 {player&&<><Circle cx={player.x} cy={player.y} r={9} fill="#FFFDF5" stroke={preview?'#A17D36':'#155ECC'} strokeWidth={2.5}/><Circle cx={player.x} cy={player.y} r={3} fill={preview?'#A17D36':'#155ECC'}/></>}
 {target&&<><Circle cx={target.x} cy={target.y} r={6} fill="#153F35" stroke="#FFFFFF" strokeWidth={2}/><Line x1={target.x} y1={target.y} x2={target.x} y2={target.y-25} stroke="#FFFFFF" strokeWidth={4}/><Line x1={target.x} y1={target.y} x2={target.x} y2={target.y-25} stroke="#153F35" strokeWidth={2}/><Path d={`M${target.x} ${target.y-25} L${target.x+16} ${target.y-19} L${target.x} ${target.y-13} Z`} fill="#C2A46A" stroke="#153F35" strokeWidth={1}/></>}
 </Svg>;
}
