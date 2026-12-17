import {orientedHoleViewport} from './holeViewport';
import type {MapPoint} from './model';
import type {OwnerExportLayout} from './ownerExportLayout';
import {planPublicHoleAerial,publicPlayingPath} from './publicHoleAerial';
import type {ReviewedHoleThumbnails} from './reviewedHoleThumbnails';

export type ManualWatchYardage = Readonly<{
 greenYards:number;
 greenFrom:'gps'|'ball'|'map';
 targetYards?:number;
}>;

export type ManualWatchMap = Readonly<{
 golfbert?:Readonly<{path:readonly MapPoint[];outline?:readonly MapPoint[]}>;
 target?:MapPoint;
 yardage?:ManualWatchYardage;
}>;

/** Descriptors only. The Watch loads public USGS imagery or the bundled reviewed photo. */
export function manualWatchHoleImage(hole:number,layout:OwnerExportLayout|undefined,
 reviewed:ReviewedHoleThumbnails|undefined,now=Date.now(),map?:ManualWatchMap){
 if(!Number.isInteger(hole)||hole<1||hole>18)return undefined;
 if(reviewed?.watchAsset&&reviewed.images[hole]){
  return JSON.stringify({source:'reviewed',hole,asset:reviewed.watchAsset});
 }
 const golfbert=map?.golfbert;
 const path=golfbert?.path??publicPlayingPath(layout,hole,now);
 if(!path)return undefined;
 const width=132,height=155;
 const extent=golfbert?.outline??path;
 const photo=planPublicHoleAerial(path,width,height,extent);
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
  expiresAt:golfbert?undefined:layout?.expiresAt,
  photo:photo?{extent:photo.extent,pixelSize:photo.imageSize,
   frame:[photo.sourceWidth,photo.sourceHeight],rotation:photo.rotation}:undefined,
 });
}
