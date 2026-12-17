import type {MapPoint,SatelliteCamera} from './model';
export type Insets=Readonly<{top:number;right:number;bottom:number;left:number}>;

// Keep individual holes tall enough to read on compact screens, with room to scroll.
export function holeImageHeight(availableHeight:number){
 return Math.max(250,Math.min(600,Math.floor(availableHeight)));
}
export function holeThumbnailSize(windowWidth:number){
 const width=Math.max(56,Math.min(76,Math.round(windowWidth*.19)));
 return {width,height:Math.round(width*1.3)};
}
const rad=Math.PI/180,merc=(p:MapPoint)=>({x:p.longitude/360,y:Math.log(Math.tan(Math.PI/4+p.latitude*rad/2))/(2*Math.PI)});
const valid=(p:MapPoint)=>Number.isFinite(p.latitude)&&Math.abs(p.latitude)<85&&Number.isFinite(p.longitude)&&Math.abs(p.longitude)<=180;
// Full source path, never a synthetic curve or straight tee/green replacement. Camera/layout math conveys no target authority.
export function orientedHoleViewport(points:readonly MapPoint[],width:number,height:number,orientation:'vertical'|'horizontal',padding:Insets,extent:readonly MapPoint[]=points){
 if(points.length<2||points.length>50000||!points.every(valid)||![width,height,...Object.values(padding)].every(Number.isFinite)||Object.values(padding).some(n=>n<0)||width-padding.left-padding.right<24||height-padding.top-padding.bottom<24)return null;
 const first=merc(points[0]),last=merc(points[points.length-1]),dx=last.x-first.x,dy=last.y-first.y;if(Math.hypot(dx,dy)<1e-9)return null;
 const axis=Math.atan2(dx,dy),heading=(axis/rad+(orientation==='horizontal'?270:0)+360)%360,c=Math.cos(heading*rad),s=Math.sin(heading*rad);
 const rotate=(p:MapPoint)=>{const m=merc(p),x=m.x-first.x,y=m.y-first.y;return{x:x*c-y*s,y:x*s+y*c};};
 if(extent.length>50000||!extent.every(valid))return null;
 const path=[...points,...extent].map(rotate),xs=path.map(p=>p.x),ys=path.map(p=>p.y),left=Math.min(...xs),right=Math.max(...xs),bottom=Math.min(...ys),top=Math.max(...ys);
 if(right-left>1/360||top-bottom>1/360)return null;
 const scale=Math.min((width-padding.left-padding.right)/Math.max(right-left,1e-9),(height-padding.top-padding.bottom)/Math.max(top-bottom,1e-9));
 const cx=(left+right)/2+(padding.right-padding.left)/(2*scale),cy=(bottom+top)/2+(padding.top-padding.bottom)/(2*scale);
 const center={longitude:(first.x+cx*c+cy*s)*360,latitude:(2*Math.atan(Math.exp((first.y-cx*s+cy*c)*2*Math.PI))-Math.PI/2)/rad};
 const project=(p:MapPoint)=>{const q=rotate(p);return{x:width/2+(q.x-cx)*scale,y:height/2-(q.y-cy)*scale};};
 const camera:SatelliteCamera={center,heading,zoom:Math.max(3,Math.min(20,Math.log2(scale/256))),pitch:0,altitude:1000};
 const unproject=(pixel:{x:number;y:number}):MapPoint|null=>{if(!Number.isFinite(pixel.x)||!Number.isFinite(pixel.y))return null;const x=cx+(pixel.x-width/2)/scale,y=cy-(pixel.y-height/2)/scale,p={longitude:(first.x+x*c+y*s)*360,latitude:(2*Math.atan(Math.exp((first.y-x*s+y*c)*2*Math.PI))-Math.PI/2)/rad};return valid(p)?p:null;};
 return{camera,project,unproject,path:points.map(project),padding};
}
