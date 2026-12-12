import type {DeliveredGroup,DeliveredHole,GeometryKind} from './realCourseOutline';
export const geometryKinds:GeometryKind[]=['tee','fairway','green','bunker','water','hole boundary'];
export const holePointLimit=20000;
export function holeGeometry(hole:DeliveredHole){const points=hole.outlines.reduce((n,p)=>n+p.points.length,0);return{points,renderable:points>0&&points<=holePointLimit,reason:points===0?'No accepted source paths':points>holePointLimit?'Renderer point limit exceeded':null};}
// Original device RAM only. Deduplicate provider hole IDs across tee selections. No storage/logging.
export function geometryCoverage(group:DeliveredGroup){
 const holes=new Map<number,DeliveredHole>();for(const c of group.courses)for(const t of c.tees)for(const h of t.holes)if(!holes.has(h.id))holes.set(h.id,h);
 const pathsByKind:Record<string,number>=Object.fromEntries(geometryKinds.map(k=>[k,0]));let mappedHoles=0,renderableHoles=0,coordinates=0;
 for(const hole of holes.values()){if(hole.outlines.length)mappedHoles++;if(holeGeometry(hole).renderable)renderableHoles++;for(const path of hole.outlines){pathsByKind[path.kind]=(pathsByKind[path.kind]??0)+1;coordinates+=path.points.length;}}
 return{uniqueHoles:holes.size,mappedHoles,renderableHoles,pathsByKind,coordinates,source:group.geometryCounts??null,classification:renderableHoles?'geometry-available' as const:mappedHoles?'renderer-limited' as const:group.geometryCounts?.gpsRecords===0?'scorecard-only' as const:'geometry-unavailable' as const};
}
export function firstDisplaySelection(group:DeliveredGroup){
 let fallback:{courseId:string|number;teeId:string|number;hole:number}|null=null;
 for(const c of group.courses)for(const t of c.tees)for(const h of t.holes){const selection={courseId:c.id,teeId:t.id,hole:h.number};fallback??=selection;if(holeGeometry(h).renderable)return selection;}
 return fallback;
}
