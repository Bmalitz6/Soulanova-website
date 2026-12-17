import {orientedHoleViewport} from './holeViewport';
import type {OwnerExportLayout} from './ownerExportLayout';
import {planPublicHoleAerial,publicPlayingPath} from './publicHoleAerial';
import type {ReviewedHoleThumbnails} from './reviewedHoleThumbnails';

/** Descriptors only. The Watch loads public USGS imagery or the bundled reviewed photo. */
export function manualWatchHoleImage(hole:number,layout:OwnerExportLayout|undefined,
 reviewed:ReviewedHoleThumbnails|undefined,now=Date.now()){
 if(!Number.isInteger(hole)||hole<1||hole>18)return undefined;
 if(reviewed?.watchAsset&&reviewed.images[hole]){
  return JSON.stringify({source:'reviewed',hole,asset:reviewed.watchAsset});
 }
 const path=publicPlayingPath(layout,hole,now);
 if(!path||!layout)return undefined;
 const width=132,height=155;
 const photo=planPublicHoleAerial(path,width,height);
 const viewport=photo??orientedHoleViewport(path,width,height,'vertical',{top:20,right:16,bottom:20,left:16});
 if(!viewport)return undefined;
 const stride=Math.max(1,Math.ceil((viewport.path.length-1)/47));
 const track=viewport.path.flatMap((point,index)=>index%stride===0||index===viewport.path.length-1
  ? [[Number((point.x/width).toFixed(5)),Number((point.y/height).toFixed(5))]] : []);
 return JSON.stringify({
  source:layout.kind==='fairwaymapper-osm'?'fairwaymapper':'opengolf',
  hole,track,expiresAt:layout.expiresAt,
  photo:photo?{extent:photo.extent,pixelSize:photo.imageSize,
   frame:[photo.sourceWidth,photo.sourceHeight],rotation:photo.rotation}:undefined,
 });
}
