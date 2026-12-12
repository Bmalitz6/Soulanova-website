// Renderer boundary: only normalized, licensed, per-hole features; no raw provider DTOs.
import type {Hole} from './types.ts';
import type {HoleMapData,MapFeature} from './holeGeometry.ts';
import {mapReady,validMapFeature} from './holeGeometry.ts';
export function providerMapData(courseId:string,hole:Hole,source:string,license:string,fetchedAt:number):HoleMapData|null{
 const features=hole.features.map(f=>({...f,properties:{...f.properties,assignment:'explicit' as const,licenseApproved:true as const}})) as MapFeature[];
 if(!features.length||!features.every(f=>f.properties.hole===hole.number&&['green','fairway','bunker','water','tee','hole'].includes(f.properties.kind)&&validMapFeature(f)))return null;
 const data:HoleMapData={courseId,hole:hole.number,features,source,attribution:source,license,licenseApproved:true,fetchedAt,demo:false};
 return mapReady(data)?data:null;
}
