import type {MapPoint} from './model';
import type {OwnerExportLayout} from './ownerExportLayout';
import {distanceMeters} from '../canonical/src/domain/golf';
import {validTouchPoint} from '../touchTarget/model';
import {orientedHoleViewport} from './holeViewport';

const service='https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer';
const earthRadius=6378137;

function mercator({latitude,longitude}:MapPoint){
  return {
    x:earthRadius*longitude*Math.PI/180,
    y:earthRadius*Math.asinh(Math.tan(latitude*Math.PI/180)),
  };
}

/** Public numbered playing lines can anchor map estimates independently of a selected tee card. */
export function publicPlayingPath(layout:OwnerExportLayout|null|undefined,hole:number,now=Date.now()){
  if(!layout||(layout.kind!=='opengolf-osm'&&layout.kind!=='fairwaymapper-osm'&&layout.kind!=='golfcore')||
    layout.ambiguousHoleNumbers?.includes(hole)||(layout.expiresAt!==undefined&&layout.expiresAt<=now))return undefined;
  const path=layout.paths.get(hole);
  if(!path||path.length<2||path.length>4096||!path.every(validTouchPoint))return undefined;
  const length=distanceMeters(path[0],path[path.length-1]);
  return Number.isFinite(length)&&length>=10&&length<=1100?path:undefined;
}

export function planPublicHoleAerial(path:readonly MapPoint[],width:number,height:number,extentPoints=path,pixelScale=3){
  if(!path.every(point=>point.latitude>=24&&point.latitude<=50&&point.longitude>=-125&&point.longitude<=-66))return null;
  const frame=orientedHoleViewport(path,width,height,'vertical',{top:20,right:16,bottom:20,left:16},extentPoints);
  if(!frame)return null;

  const center=mercator(frame.camera.center);
  const neighbor=frame.unproject({x:width/2+1,y:height/2});
  if(!neighbor)return null;
  const next=mercator(neighbor);
  const metersPerPoint=Math.hypot(next.x-center.x,next.y-center.y);
  if(!Number.isFinite(metersPerPoint)||metersPerPoint<=0)return null;

  const radians=frame.camera.heading*Math.PI/180;
  const cosine=Math.abs(Math.cos(radians)),sine=Math.abs(Math.sin(radians));
  // Request the north-up image around all four corners of the rotated viewport.
  const sourceWidth=Math.ceil(width*cosine+height*sine)+2;
  const sourceHeight=Math.ceil(width*sine+height*cosine)+2;
  const halfWidth=sourceWidth*metersPerPoint/2,halfHeight=sourceHeight*metersPerPoint/2;
  if(Math.max(halfWidth,halfHeight)>1600)return null;

  const scale=Math.min(pixelScale,1280/Math.max(sourceWidth,sourceHeight));
  const imageSize=[Math.round(sourceWidth*scale),Math.round(sourceHeight*scale)];
  const extent=[center.x-halfWidth,center.y-halfHeight,center.x+halfWidth,center.y+halfHeight];
  const imageQuery=new URLSearchParams({
    bbox:extent.map(value=>value.toFixed(3)).join(','),
    bboxSR:'3857',imageSR:'3857',size:imageSize.join(','),format:'jpg',
    interpolation:'RSP_BilinearInterpolation',f:'image',
  });
  const centerQuery=new URLSearchParams({
    geometryType:'esriGeometryPoint',geometry:JSON.stringify({...center,spatialReference:{wkid:3857}}),
    returnGeometry:'false',returnCatalogItems:'false',f:'json',
  });
  return {
    uri:service+'/exportImage?'+imageQuery.toString(),
    coverageUrl:service+'/identify?'+centerQuery.toString(),
    sourceWidth,sourceHeight,rotation:-frame.camera.heading,path:frame.path,project:frame.project,unproject:frame.unproject,
    extent,imageSize,
  };
}

export async function hasPublicAerialCoverage(url:string,signal:AbortSignal){
  const response=await fetch(url,{signal});
  if(!response.ok)return false;
  const data=await response.json() as {value?:unknown;error?:unknown};
  if(data.error||typeof data.value!=='string')return false;
  const bands=data.value.split(',');
  return bands.length>=3&&bands.slice(0,3).every(band=>/^\s*\d{1,3}\s*$/.test(band)&&Number(band)<=255);
}
