// In-memory reviewed image boundary. No transport, URL loading, file/device caching or inferred geometry.
import type {HoleMapData} from './holeGeometry.ts';import {mapCoordinates} from './holeGeometry.ts';
import type {Camera} from './mapProjection.ts';import {fitCamera,panCamera,mercatorMeters,fromMercatorMeters,project} from './mapProjection.ts';
export type ReviewedHoleImagery={imageId:string;courseId:string;hole:number;sourceKind:'STRACKA'|'USDA-NAIP'|'SYNTHETIC';attribution:string;license:string;dataUri:string;extent:{xmin:number;ymin:number;xmax:number;ymax:number};coordinateSystem:'EPSG:3857';fetchedAt:number;expiresAt:number;displayPermitted:true;georeferencingReviewed:true};
export function reviewedImage(image:ReviewedHoleImagery|undefined,data:HoleMapData|null,sourceExpiresAt:number,now:number,demo:boolean):ReviewedHoleImagery|null{
 if(!image||!data||!Number.isFinite(now)||!Number.isFinite(sourceExpiresAt)||sourceExpiresAt<=now)return null;
 if(image.courseId!==data.courseId||image.hole!==data.hole||!image.imageId?.trim()||!image.attribution?.trim()||!image.license?.trim()||image.coordinateSystem!=='EPSG:3857'||image.displayPermitted!==true||image.georeferencingReviewed!==true)return null;
 if(!['STRACKA','USDA-NAIP','SYNTHETIC'].includes(image.sourceKind)||demo!==(image.sourceKind==='SYNTHETIC'))return null;
 if(![image.fetchedAt,image.expiresAt].every(Number.isFinite)||image.fetchedAt<0||image.fetchedAt>now||image.expiresAt<=now||image.expiresAt>sourceExpiresAt||image.expiresAt<=image.fetchedAt)return null;
 if(typeof image.dataUri!=='string'||image.dataUri.length>8_000_000||!/^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/)[A-Za-z0-9+/=]+$/.test(image.dataUri))return null;
 const e=image.extent;if(!e||![e.xmin,e.ymin,e.xmax,e.ymax].every(Number.isFinite)||e.xmax<=e.xmin||e.ymax<=e.ymin||e.xmax-e.xmin>5000||e.ymax-e.ymin>5000)return null;
 if(!mapCoordinates(data).every(c=>{const p=mercatorMeters(c);return p.x>=e.xmin&&p.x<=e.xmax&&p.y>=e.ymin&&p.y<=e.ymax;}))return null;
 return image;
}
export function imagePlacement(image:ReviewedHoleImagery,camera:Camera){const e=image.extent,nw=project(camera,fromMercatorMeters({x:e.xmin,y:e.ymax})),se=project(camera,fromMercatorMeters({x:e.xmax,y:e.ymin}));return{left:nw.x,top:nw.y,width:se.x-nw.x,height:se.y-nw.y};}
// Reserve the right64pt for controls; Fit never places source features beneath them.
export function fitHoleCamera(coords:Parameters<typeof fitCamera>[0],width:number,height:number){const fitted=fitCamera(coords,Math.max(1,width-64),height,24);return fitted?panCamera({...fitted,width,height},-32,0):null;}
