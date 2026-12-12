import type {Hole} from '../canonical/src/domain/types';
import {validArea,type MapFeature,type MapInput,type Surface} from './geometry';
// Existing normalized, CC0 fictional course only. This can never grant real STRACKA area authority.
export function fromExistingFictionalHole(courseId:string,hole:Hole,now:number,expiresAt:number):MapInput{
  if(!courseId.startsWith('DEMO:')||!Number.isFinite(now)||now>=expiresAt)return{source:'offline-design-fixture',features:[]};
  const permitted=new Set<Surface>(['fairway','green','bunker','water','tee']);
  const rows=hole.features.filter(f=>f.properties.license==='CC0-1.0'&&f.properties.source.startsWith('DEMO')&&f.properties.hole===hole.number&&permitted.has(f.properties.kind as Surface)&&f.geometry.type==='Polygon'&&f.geometry.coordinates.length===1);
  const vertices=rows.flatMap(f=>f.geometry.type==='Polygon'?f.geometry.coordinates[0]:[]);
  if(!vertices.length||vertices.length>20000||!vertices.every(p=>p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=85))return{source:'offline-design-fixture',features:[]};
  const center=vertices.reduce((r,p)=>[r[0]+p[0]/vertices.length,r[1]+p[1]/vertices.length],[0,0]);
  const cos=Math.cos(center[1]*Math.PI/180);
  const features:MapFeature[]=rows.map((f,i)=>{
    const points=f.geometry.type==='Polygon'?f.geometry.coordinates[0].map(p=>[(p[0]-center[0])*cos,p[1]-center[1]] as const):[];
    return{id:'existing-demo-'+i,kind:f.properties.kind as Surface,points,areaReviewed:validArea(points)};
  });
  return{source:'offline-design-fixture',features};
}
