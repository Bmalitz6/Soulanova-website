import {orientedHoleViewport} from './holeViewport';
import type {MapPoint} from './model';
import type {OwnerExportLayout} from './ownerExportLayout';
import {planPublicHoleAerial,publicPlayingPath} from './publicHoleAerial';
import type {ReviewedHoleThumbnails} from './reviewedHoleThumbnails';
import type {HoleTrackPoint} from './HoleShotTrack';
import {golfbertFramingStart,plausibleMapReference,type readGolfbertPreviewHole} from './golfbertPreview';
import {holeFocusOutline,holeTarget} from './holeFocus';
import {distanceMeters,validCoordinate} from '../canonical/src/domain/golf';
import {greenBoundaryTargets} from './greenDistances';
import type {MappedHighlightSet} from './mappedHighlights';

export type ManualWatchYardage = Readonly<{
 greenYards:number;
 greenFrom:'gps'|'ball'|'map';
 targetYards?:number;
}>;

export type ManualWatchMap = Readonly<{
 golfbert?:Readonly<{path:readonly MapPoint[];outline?:readonly MapPoint[]}>;
 target?:MapPoint;
 reviewedTarget?:HoleTrackPoint;
 yardage?:ManualWatchYardage;
 greenTargets?:WatchGreenTargets;
}>;

export type WatchGreenTargets = Readonly<{
 reference:MapPoint;
 front?:MapPoint;
 center?:MapPoint;
 back?:MapPoint;
 tee?:MapPoint;
}>;

export function watchGreenTargets(reference:MapPoint|undefined,approach:MapPoint|undefined,tee:MapPoint|undefined,
 golfbert?:Pick<Awaited<ReturnType<typeof readGolfbertPreviewHole>>,'polygons'>,highlights?:MappedHighlightSet|null):WatchGreenTargets|undefined {
 if(!reference||!validCoordinate(reference))return;
 const golfbertBoundaries=golfbert?.polygons.filter(polygon=>polygon.key.startsWith('Green')&&polygon.points.length>=3).map(({points})=>{
  // Golfbert supplies complete polygons with an implicitly closed edge.
  const first=points[0],last=points[points.length-1];
  const ring=first.latitude===last.latitude&&first.longitude===last.longitude?points:[...points,first];
  return {rings:[ring],source:'Golfbert boundary' as const};
 })??[];
 const mappedBoundaries=highlights?.surfaces.filter(surface=>surface.kind==='green').map(({rings})=>({
  rings,source:'FairwayMapper / OpenStreetMap boundary' as const,
 }))??[];
 const measured=approach&&(greenBoundaryTargets(reference,approach,golfbertBoundaries)??
  greenBoundaryTargets(reference,approach,mappedBoundaries));
 return measured?{reference,front:measured.front,center:measured.center,back:measured.back,tee}:{reference,tee};
}

export function initialGolfbertWatchMap(map:Awaited<ReturnType<typeof readGolfbertPreviewHole>>,yards?:number):ManualWatchMap|undefined {
 const verifiedTee=!!map.teeName&&(!yards||plausibleMapReference(map.tee,map.green,yards));
 const start=verifiedTee?map.tee:golfbertFramingStart(map,yards??0,false);
 if(!start)return;
 const path=[start,map.green];
 const points=map.polygons.filter(polygon=>!polygon.key.startsWith('Water')).flatMap(polygon=>polygon.points);
 const target=holeTarget(start,map.green);
 return {
  golfbert:{path,outline:holeFocusOutline(points,start,map.green,18)},target,
  greenTargets:watchGreenTargets(map.green,start,verifiedTee?start:undefined,map),
  yardage:{greenYards:Math.round(distanceMeters(target,map.green)/.9144),greenFrom:'ball',
   targetYards:verifiedTee?Math.round(distanceMeters(start,target)/.9144):undefined},
 };
}

/** Descriptors only. The Watch loads public USGS imagery or the bundled reviewed photo. */
export function manualWatchHoleImage(hole:number,layout:OwnerExportLayout|undefined,
 reviewed:ReviewedHoleThumbnails|undefined,now=Date.now(),map?:ManualWatchMap){
 if(!Number.isInteger(hole)||hole<1||hole>18)return undefined;
 if(reviewed?.watchAsset&&reviewed.images[hole]){
  return JSON.stringify({source:'reviewed',hole,asset:reviewed.watchAsset,target:map?.reviewedTarget,greenTargets:map?.greenTargets});
 }
 const golfbert=map?.golfbert;
 const path=golfbert?.path??publicPlayingPath(layout,hole,now);
 if(!path)return undefined;
 const width=112,height=172;
 const extent=golfbert?.outline??path;
 const photo=planPublicHoleAerial(path,width,height,extent,4);
 const viewport=photo??orientedHoleViewport(path,width,height,'vertical',{top:20,right:16,bottom:20,left:16},extent);
 if(!viewport)return undefined;
 const stride=Math.max(1,Math.ceil((viewport.path.length-1)/47));
 const normalized=(point:{x:number;y:number})=>[Number((point.x/width).toFixed(5)),Number((point.y/height).toFixed(5))];
 const track=viewport.path.flatMap((point,index)=>index%stride===0||index===viewport.path.length-1
  ? [normalized(point)] : []);
 const target=map?.target?normalized(viewport.project(map.target)):undefined;
 return JSON.stringify({
  source:golfbert?'golfbert':layout?.kind==='fairwaymapper-osm'?'fairwaymapper':'opengolf',
  hole,track,target:target?.every(value=>value>=0&&value<=1)?target:undefined,
  viewport:[width,height],
  greenTargets:map?.greenTargets??{reference:path[path.length-1]},
  expiresAt:golfbert?undefined:layout?.expiresAt,
  photo:photo?{extent:photo.extent,pixelSize:photo.imageSize,
   frame:[photo.sourceWidth,photo.sourceHeight],rotation:photo.rotation}:undefined,
 });
}
