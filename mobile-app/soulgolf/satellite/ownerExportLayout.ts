import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {supportsOtterkill} from '../canonical/src/data/otterkill/course';
import {holes} from '../canonical/src/data/otterkill/assets';
import {toCoordinate} from '../canonical/src/domain/otterkill/domain';
import {fitTeeToGreenCamera} from './model';
import {orientedHoleViewport} from './holeViewport';
import {validatedLayoutContext,type LayoutContext} from './layoutContext';
import type {MapPoint} from './model';
import type {NationalCoursePack} from './nationalCoursePack';
export type OwnerExportLayout=Readonly<{kind:'owner-osm-layout'|'fairwaymapper-osm'|'opengolf-osm'|'golfcore';sourceHash:string;sourceURL:string;attribution:string;holeNumbers:readonly number[];ambiguousHoleNumbers?:readonly number[];paths:ReadonlyMap<number,readonly MapPoint[]>;facts?:ReadonlyMap<number,Readonly<{par?:number;allocation?:number}>>;fetchedAt?:string;verifiedPublicId?:string;expiresAt?:number;directoryKey?:string;context?:ReadonlyMap<number,readonly LayoutContext[]>;nationalPack?:NationalCoursePack;nationalDelivery?:'hosted'|'cached'|'bundled'|'preview';geometryFallback?:true}>;
export type DisplayCourseChain=Readonly<{key:string;kind:string;points:readonly MapPoint[]}>;
/** STRACKA facts and outlines are independent. Keep any provider geometry, but
 * use the receipt-bound FairwayMapper line when the selected hole has no
 * provider playing path instead of allowing an empty provider array to erase it. */
export function preserveVerifiedCourseGeometry(provider:readonly DisplayCourseChain[],outline:readonly DisplayCourseChain[],layout:OwnerExportLayout|null|undefined,hole:number):readonly DisplayCourseChain[]{
 const base=provider.length?provider:outline,hasProviderPath=base.some(row=>['FairwayTrace','GreenTrace','TeeboxTrace'].includes(row.kind)),path=layout?.paths.get(hole);
 return path&&path.length>=2&&!hasProviderPath?[...base,{key:`fairwaymapper-hole-${hole}`,kind:'FairwayMapper',points:path}]:base;
}
let contexts:ReadonlyMap<number,readonly LayoutContext[]>|null=null;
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
 if(!contexts){const rows=new Map<number,readonly LayoutContext[]>();for(const asset of holes.filter(h=>h.number<=3)){const g=asset.geometry;const surfaces=g.shapes.flatMap((shape:{index:number;exportId:string;kind:string;rings:number[][][]})=>{const rings=shape.rings.map((r:number[][])=>r.map((pair:number[])=>toCoordinate({x:pair[0],y:pair[1]},g.view)));const valid=validatedLayoutContext(String(shape.index)+':'+shape.exportId,shape.kind,rings);return valid?[valid]:[];});rows.set(asset.number,surfaces);}contexts=rows;}
 const numbers=[...paths.keys()].sort((a,b)=>a-b);if(numbers.length!==18||numbers.some((n,i)=>n!==i+1))return null;
 return{kind:'owner-osm-layout',sourceHash,sourceURL:'https://www.fairwaymapper.com/map/otterkill-country-club-us',attribution:'© OpenStreetMap contributors · ODbL 1.0 · owner FairwayMapper export',holeNumbers:numbers,paths,context:contexts};
}
export function ownerLayoutCamera(layout:OwnerExportLayout|null|undefined,hole:number,width:number,height:number,thumbnail=false,extent?:readonly MapPoint[]){
 const p=layout?.paths.get(hole);if(!p||p.length<2)return null;
 if(!thumbnail&&layout?.kind==='owner-osm-layout'&&hole>3){
  return fitTeeToGreenCamera(p,p[0],p[p.length-1],width,height);
 }
 const orientation=thumbnail&&width>height?'horizontal':'vertical';
 const padding=thumbnail?{left:10,right:10,top:10,bottom:14}:{left:22,right:22,top:18,bottom:24};
 const fit=orientedHoleViewport(p,width,height,orientation,padding,extent);
 return fit?.camera??(extent?orientedHoleViewport(p,width,height,orientation,padding)?.camera:null)??null;
}
