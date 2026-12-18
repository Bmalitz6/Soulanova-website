import {distanceMeters} from '../canonical/src/domain/golf';
import {pointInRing} from '../courseExplorer/domain/holeGeometry';
import {validTouchPoint} from '../touchTarget/model';
import {nearestMappedEdge} from './hazardDistances';
import type {MapPoint} from './model';
import type {OwnerExportLayout} from './ownerExportLayout';
import type {NationalGreenPoints} from './nationalCoursePack';

export function mapEstimateYards(from:MapPoint|null|undefined,to:MapPoint|null|undefined) {
 if(!validTouchPoint(from)||!validTouchPoint(to))return null;
 const yards=distanceMeters(from,to)/.9144;
 return Number.isFinite(yards)&&yards<=2200?yards:null;
}

type MappedHazard = {key:string;label:'Water'|'Bunker';points:readonly MapPoint[]};

export function nearbyMappedHazards(
 layout:OwnerExportLayout|null|undefined,hole:number,visibleOutline:readonly MapPoint[]|undefined,now=Date.now(),
):MappedHazard[]{
 if(layout?.kind!=='fairwaymapper-osm'||layout.sourceURL!=='https://api.fairwaymapper.com/api/interpreter'||
    !layout.sourceHash||!layout.paths.has(hole)||!visibleOutline?.length||
    (layout.expiresAt!==undefined&&layout.expiresAt<=now))return[];
 const outline=visibleOutline.map(p=>[p.longitude,p.latitude]);
 // Nearby polygons provide map references only. They do not establish hole ownership or carries.
 return (layout.context?.get(hole)??[]).flatMap(surface=>{
  const label=surface.kind==='bunker'?'Bunker':surface.kind==='water_hazard'?'Water':null;
  const points=surface.rings[0];
  if(!label||!points?.some(point=>pointInRing(point,outline)))return[];
  return [{key:surface.key,label,points}];
 });
}

export function mapReferenceDistanceRows(
 origin:MapPoint|null|undefined,green:MapPoint|null|undefined,hazards:readonly MappedHazard[],
){
 if(!validTouchPoint(origin))return[];
 const greenYards=mapEstimateYards(origin,green);
 if(greenYards===null)return[];
 const rows=hazards.flatMap(hazard=>{
  const edge=nearestMappedEdge(origin,hazard.points);
  return edge&&edge.yards<=2200?[{
   key:hazard.key,label:hazard.label+' near edge',yards:edge.yards,center:false,
  }]:[];
 }).sort((a,b)=>a.yards-b.yards);
 return [{key:'green-reference',label:'Green ref.',yards:greenYards,center:true},...rows];
}

/** Estimated distances to the independent mapped green targets. */
export function nationalGreenDistanceRows(origin:MapPoint|null|undefined,green:NationalGreenPoints|undefined){
 if(!green)return [];
 return (['back','center','front'] as const).flatMap(role=>{
  const yards=mapEstimateYards(origin,green[role]);
  return yards===null?[]:[{key:'green-'+role,label:role==='center'?'Green Center':role==='back'?'Back Edge':'Front Edge',yards,center:role==='center'}];
 });
}
