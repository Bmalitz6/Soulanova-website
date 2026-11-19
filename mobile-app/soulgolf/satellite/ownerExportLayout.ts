import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {supportsOtterkill} from '../canonical/src/data/otterkill/course';
import {holes} from '../canonical/src/data/otterkill/assets';
import {toCoordinate} from '../canonical/src/domain/otterkill/domain';
import {fitTeeToGreenCamera} from './model';
import type {MapPoint} from './model';
export type OwnerExportLayout=Readonly<{kind:'owner-osm-layout';sourceHash:string;sourceURL:string;attribution:string;holeNumbers:readonly number[];paths:ReadonlyMap<number,readonly MapPoint[]>}>;
const sourceHash='ef597bffe34a15f2b4c5d1d5cd2677dde4105433177176bf47e35ad5b53ba2b3';
// Existing owner-approved export only; no FairwayMapper service, images or private/STRACKA data.
// Path endpoints frame imagery only. They never become tee, green, pin or GPS distance targets.
export function ownerExportLayout(course:DiscoveryCourse,developmentOwnerAllowed=false):OwnerExportLayout|null{
 if(!developmentOwnerAllowed||course.course?.demo)return null;
 const candidate={...course.course,id:course.course?.id??course.key,name:course.name,city:course.city,state:course.state,postalCode:course.zip??course.course?.postalCode,holes:[],tees:[],demo:false,source:course.source};
 if(!supportsOtterkill(candidate))return null;
 const paths=new Map<number,readonly MapPoint[]>();
 for(const asset of holes){const g=asset.geometry;if(g.sourceHash!==sourceHash||g.hole!==asset.number||paths.has(asset.number)||!Array.isArray(g.line)||g.line.length<2||g.line.length>256)return null;
  const points=g.line.map((pair:number[])=>toCoordinate({x:pair[0],y:pair[1]},g.view));
  if(points.some((p:MapPoint)=>!Number.isFinite(p.latitude)||!Number.isFinite(p.longitude)||p.latitude<41.43||p.latitude>41.49||p.longitude< -74.26||p.longitude> -74.19))return null;
  paths.set(asset.number,points);
 }
 const numbers=[...paths.keys()].sort((a,b)=>a-b);if(numbers.length!==18||numbers.some((n,i)=>n!==i+1))return null;
 return{kind:'owner-osm-layout',sourceHash,sourceURL:'https://www.fairwaymapper.com/map/otterkill-country-club-us',attribution:'© OpenStreetMap contributors · ODbL 1.0 · owner FairwayMapper export',holeNumbers:numbers,paths};
}
export function ownerLayoutCamera(layout:OwnerExportLayout|null|undefined,hole:number,width:number,height:number,thumbnail=false){
 const p=layout?.paths.get(hole);if(!p||p.length<2)return null;
 const camera=fitTeeToGreenCamera(p,p[0],p[p.length-1],thumbnail?height*2:width,thumbnail?width*2:height);
 return camera&&thumbnail?{...camera,heading:(camera.heading+270)%360,zoom:Math.max(3,camera.zoom-1)}:camera;
}
