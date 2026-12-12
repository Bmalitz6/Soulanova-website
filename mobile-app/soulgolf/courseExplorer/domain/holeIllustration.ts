import type { Coordinate } from './types.ts';
import type { Camera, Point } from './mapProjection.ts';
import { project, unproject } from './mapProjection.ts';
import type { HoleMapData, MapTarget } from './holeGeometry.ts';
import { geometryPoints, selectMapTarget } from './holeGeometry.ts';
import { holeFrame, individualHoleFeatures, individualHoleReady } from './holeFraming.ts';
export const ILLUSTRATION_VERSION='54.1'; // Bump when projection/serialization/style rules change.
export type IllustrationShape={kind:string;d?:string;point?:Point;fill:string;stroke:string;dash?:string;strokeWidth:number};
export type HoleIllustration={key:string;signature:string;version:string;courseId:string;hole:number;geometryVersion:string;camera:Camera;shapes:IllustrationShape[];svg:string;attribution:string;license:string;demo:boolean;partial:boolean};
export const premiumIllustrationPaint=(kind:string)=>/green/.test(kind)?{fill:'#8EB17C',stroke:'#153F35'}:/bunker|sand/.test(kind)?{fill:'#F1E9D5',stroke:'#C2A46A'}:/water|hazard/.test(kind)?{fill:'#B6D2D0',stroke:'#537D78'}:/tee/.test(kind)?{fill:'#153F35',stroke:'#F5F2E9'}:{fill:'#C9DABC',stroke:'#77937B'};
export function compactIllustrationHeight(availableHeight:number):number {return Number.isFinite(availableHeight)&&availableHeight>0?Math.round(availableHeight*.4):240;}
function digest(value:string):string{let n=2166136261;for(let i=0;i<value.length;i++){n^=value.charCodeAt(i);n=Math.imul(n,16777619);}return (n>>>0).toString(16).padStart(8,'0');}
export function illustrationSignature(data:HoleMapData,width=144,height=192):string|null{
 if(!individualHoleReady(data))return null;
 const features=individualHoleFeatures(data).map(f=>[f.properties.kind,f.properties.sourceId??'',f.geometry]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
 return JSON.stringify([ILLUSTRATION_VERSION,data.courseId,data.hole,data.source,data.license,data.attribution,data.demo,width,height,features]);
}
export function illustrationKey(data:HoleMapData,width=144,height=192):string|null{const signature=illustrationSignature(data,width,height);return signature?JSON.stringify([data.courseId,data.hole,ILLUSTRATION_VERSION,width,height,digest(signature)]):null;}
export function illustrationSVG(shapes:IllustrationShape[],camera:Camera):string{
 const elements=shapes.map(s=>s.point?`<circle cx="${s.point.x.toFixed(2)}" cy="${s.point.y.toFixed(2)}" r="3.5" fill="${s.fill}" stroke="${s.stroke}" stroke-width="1.2"/>`:`<path d="${s.d}" fill="${s.fill}" stroke="${s.stroke}" stroke-width="${s.strokeWidth}"${s.dash?` stroke-dasharray="${s.dash}"`:''} stroke-linecap="round" stroke-linejoin="round" fill-rule="evenodd"/>`).join('');
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${camera.width} ${camera.height}" width="${camera.width}" height="${camera.height}"><rect width="100%" height="100%" fill="#F5F2E9"/>${elements}</svg>`;
}
export function compileHoleIllustration(data:HoleMapData,width=144,height=192):HoleIllustration|null{
 const signature=illustrationSignature(data,width,height),camera=holeFrame(data,width,height),key=illustrationKey(data,width,height);
 if(!signature||!camera||!key)return null;
 const features=individualHoleFeatures(data).sort((a,b)=>Number(/green|tee/.test(a.properties.kind))-Number(/green|tee/.test(b.properties.kind)));
 const shapes:IllustrationShape[]=features.map(f=>{
  const g=f.geometry,kind=f.properties.kind;
  if(g.type==='Point')return{kind,point:project(camera,geometryPoints(g)[0]),...premiumIllustrationPaint(kind),strokeWidth:1.2};
  const rings=g.type==='Polygon'?g.coordinates:[g.coordinates];
  const d=rings.map(r=>r.map((c,i)=>{const p=project(camera,{longitude:c[0],latitude:c[1]});return `${i?'L':'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`;}).join(' ')+(g.type==='Polygon'?' Z':'')).join(' ');
  // A playing line stays a line: never inflate it into an invented fairway or green.
  return{kind,d,...(g.type==='LineString'?{fill:'none',stroke:'#C2A46A',dash:'4 3'}:premiumIllustrationPaint(kind)),strokeWidth:g.type==='LineString'?2:1};
 });
 return{key,signature,version:ILLUSTRATION_VERSION,courseId:data.courseId,hole:data.hole,geometryVersion:digest(signature),camera,shapes,svg:illustrationSVG(shapes,camera),attribution:data.attribution,license:data.license,demo:data.demo,partial:!features.some(f=>f.properties.kind==='green')||!features.some(f=>f.properties.kind==='tee')};
}
export function illustrationViewport(model:HoleIllustration,width:number,height:number){const scale=Math.min(width/model.camera.width,height/model.camera.height);return{scale,x:(width-model.camera.width*scale)/2,y:(height-model.camera.height*scale)/2};}
export function illustrationCoordinate(model:HoleIllustration,point:Point,width:number,height:number):Coordinate|null{
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0||!Number.isFinite(point.x)||!Number.isFinite(point.y))return null;
 const box=illustrationViewport(model,width,height),p={x:(point.x-box.x)/box.scale,y:(point.y-box.y)/box.scale};
 if(p.x<0||p.y<0||p.x>model.camera.width||p.y>model.camera.height)return null;
 return unproject(model.camera,p);
}
export function illustrationTarget(model:HoleIllustration,data:HoleMapData,point:Point,width:number,height:number):MapTarget|null{
 // Identity AND exact geometry signature must agree; the hash alone is never trusted.
 if(model.signature!==illustrationSignature(data,model.camera.width,model.camera.height)||model.courseId!==data.courseId||model.hole!==data.hole)return null;
 const coordinate=illustrationCoordinate(model,point,width,height);return coordinate?selectMapTarget(data,coordinate):null;
}
export function validIllustration(raw:unknown,signature:string):raw is HoleIllustration{
 try{const m=raw as HoleIllustration;return !!m&&m.signature===signature&&m.version===ILLUSTRATION_VERSION&&Number.isFinite(m.camera?.width)&&m.camera.width>=40&&Number.isFinite(m.camera.height)&&m.camera.height>=40&&Array.isArray(m.shapes)&&m.shapes.length<=1500&&m.shapes.every(s=>typeof s.kind==='string'&&(!s.d||/^[MLZ0-9., \-]+$/.test(s.d))&&(!s.point||(Number.isFinite(s.point.x)&&Number.isFinite(s.point.y)))&&/^(#[A-Fa-f0-9]{6}|none)$/.test(s.fill)&&/^#[A-Fa-f0-9]{6}$/.test(s.stroke)&&Number.isFinite(s.strokeWidth)&&s.strokeWidth>0&&s.strokeWidth<=4&&(!s.dash||/^[0-9 ]+$/.test(s.dash)))&&m.svg===illustrationSVG(m.shapes,m.camera);}catch{return false;}
}
