import {orientedHoleViewport} from './holeViewport';
import type {MapPoint} from './model';
import type {OwnerExportLayout} from './ownerExportLayout';
import {planPublicHoleAerial,publicPlayingPath} from './publicHoleAerial';
import type {ReviewedHoleThumbnails} from './reviewedHoleThumbnails';
import type {HoleTrackPoint} from './HoleShotTrack';
import {canFallbackToSingleGolfbertPreview,golfbertFramingStart,golfbertPreviewCourse,pairMapForHole,plausibleMapReference,
 readGolfbertPreviewBatch,readGolfbertPreviewHole,type PairMap} from './golfbertPreview';
import {holeFocusOutline,holeTarget} from './holeFocus';
import {distanceMeters,validCoordinate} from '../canonical/src/domain/golf';
import {greenBoundaryTargets} from './greenDistances';
import {mappedHighlightSet,type MappedHighlightSet} from './mappedHighlights';
import {nationalGreenPoints} from './nationalCoursePack';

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
 const national=nationalGreenPoints(layout,hole);
 if(reviewed?.watchAsset&&reviewed.images[hole]){
  return JSON.stringify({source:'reviewed',hole,asset:reviewed.watchAsset,target:map?.reviewedTarget,greenTargets:national??map?.greenTargets});
 }
 const golfbert=national?undefined:map?.golfbert;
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
  greenTargets:national??map?.greenTargets??{reference:path[path.length-1]},
  expiresAt:golfbert?undefined:layout?.expiresAt,
  photo:photo?{extent:photo.extent,pixelSize:photo.imageSize,
   frame:[photo.sourceWidth,photo.sourceHeight],rotation:photo.rotation}:undefined,
 });
}

export function manualWatchLayoutImage(hole: number, layout?: OwnerExportLayout, reviewed?: ReviewedHoleThumbnails) {
 const path = publicPlayingPath(layout, hole);
 const greenTargets = nationalGreenPoints(layout,hole)??(path && watchGreenTargets(path[path.length - 1], path[0], undefined, undefined, mappedHighlightSet(layout, hole)));
 return manualWatchHoleImage(hole, layout, reviewed, Date.now(), {greenTargets});
}

/** Prepare all selected round maps before the first Watch transfer. */
export function prepareNationalWatchImages(layout:OwnerExportLayout|undefined,holeCount:number){
 if(!layout?.nationalPack||![9,18].includes(holeCount)||holeCount>layout.nationalPack.identity.physicalHoles)return undefined;
 const images=new Map<number,string>();
 for(let hole=1;hole<=holeCount;hole++){
  const image=manualWatchLayoutImage(hole,layout);
  if(!image)return undefined;
  images.set(hole,image);
 }
 return images;
}

/** Prepares the same numbered, identity-checked geometry the phone already uses. */
export async function prepareManualWatchGolfbertImages(input: {
 courseId:string|number; courseName:string; routes:readonly PairMap[];
 holes:readonly {number:number;yards?:number}[]; reviewed?:ReviewedHoleThumbnails;
 signal:AbortSignal; onImage:(hole:number,image:string)=>void;
}) {
 const groups = new Map<number, {label:string; holes:{display:number; provider:number; yards?:number}[]}>();
 for (const row of input.holes) {
  const pair = pairMapForHole(input.routes, row.number);
  const id = pair?.id ?? golfbertPreviewCourse(input.courseId)?.id;
  if (!id || input.signal.aborted) continue;
  const publish = (map:Awaited<ReturnType<typeof readGolfbertPreviewHole>>) => {
   const descriptor = manualWatchHoleImage(row.number, undefined, input.reviewed, Date.now(), initialGolfbertWatchMap(map,row.yards));
   if (descriptor) input.onImage(row.number, descriptor);
  };
  const available = pair?.previews?.[pair.hole];
  if (available) { publish(available); continue; }
  const group = groups.get(id) ?? {label:pair?.label ?? input.courseName,holes:[]};
  group.holes.push({display:row.number, provider:pair?.hole ?? row.number, yards:row.yards});
  groups.set(id, group);
 }
 for (const [id, group] of groups) {
  for (let index = 0; index < group.holes.length && !input.signal.aborted; index += 3) {
   const batch = group.holes.slice(index, index + 3);
   let previews:Awaited<ReturnType<typeof readGolfbertPreviewBatch>>;
   try {
    previews = await readGolfbertPreviewBatch(id, batch.map(hole=>hole.provider), group.label, input.signal);
   } catch (error) {
    if (!input.signal.aborted && canFallbackToSingleGolfbertPreview(error)) {
     previews = {};
     for (const row of batch) {
      try {
       previews[row.provider] = await readGolfbertPreviewHole('golfbert-preview-'+id, row.provider, undefined, group.label, input.signal);
      } catch { break; }
     }
    } else { break; }
   }
   if (input.signal.aborted) return;
   for (const row of batch) {
    const map = previews[row.provider];
    if (!map) continue;
    const descriptor = manualWatchHoleImage(row.display, undefined, input.reviewed, Date.now(), initialGolfbertWatchMap(map,row.yards));
    if (descriptor) input.onImage(row.display, descriptor);
   }
   // A partial response can indicate the provider's cooldown. Keep the holes
   // already delivered and use the existing map fallback for the other holes.
   if (Object.keys(previews).length < batch.length) break;
  }
 }
}
