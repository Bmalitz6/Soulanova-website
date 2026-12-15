import {fittedTransform,mapTransform,zoomAt,type MapTransform} from './model';
export type Touch=Readonly<{pageX:number;pageY:number;locationX?:number;locationY?:number}>;
type Pixel={x:number;y:number};
type TargetAdapter={current:()=>Pixel|null;select:(pixel:Pixel)=>void};
const pixel=(touch:Touch):Pixel=>({x:touch.locationX??touch.pageX,y:touch.locationY??touch.pageY});
// Local gestures only. A one-finger target drag is distinct from panning; pinch never creates a tap.
export function createGeographicInteraction(width:number,height:number,commit:(t:MapTransform)=>void,cameraLocked=false){
 let current=fittedTransform,start=current,span:number|null=null,count=0,dx0=0,dy0=0,target:TargetAdapter|null=null,dragging=false,moved=false,multi=false,lastPixel:Pixel|null=null;
 const apply=(next:MapTransform)=>{if(current.scale!==next.scale||current.x!==next.x||current.y!==next.y){current=next;commit(next);}};
 const separation=(touches:readonly Touch[])=>touches.length>=2?Math.hypot(touches[1].pageX-touches[0].pageX,touches[1].pageY-touches[0].pageY):null;
 const beginMode=(touches:readonly Touch[],dx=0,dy=0)=>{start=current;span=separation(touches);count=touches.length;dx0=dx;dy0=dy;};
 return{configureTarget(value:TargetAdapter|null){target=value;},begin(touches:readonly Touch[]){beginMode(touches);moved=false;multi=touches.length>1;lastPixel=touches[0]?pixel(touches[0]):null;const selected=target?.current();dragging=!!selected&&!!lastPixel&&!multi&&Math.hypot(selected.x-lastPixel.x,selected.y-lastPixel.y)<=22;},move(touches:readonly Touch[],dx:number,dy:number){if(Math.hypot(dx,dy)>6)moved=true;if(touches[0])lastPixel=pixel(touches[0]);if(touches.length>1){multi=true;dragging=false;}if(touches.length!==count){beginMode(touches,dx,dy);return;}if(dragging&&lastPixel){target?.select(lastPixel);return;}if(cameraLocked)return;if(touches.length>=2&&span){const next=separation(touches);if(next)apply(zoomAt(start,next/span,{x:width/2,y:height/2},width,height));}else apply(mapTransform({...start,x:start.x+dx-dx0,y:start.y+dy-dy0},width,height));},end(){if(lastPixel&&!multi&&(dragging||!moved))target?.select(lastPixel);dragging=false;count=0;},cancel(){dragging=false;count=0;lastPixel=null;},fit(){apply(fittedTransform);},zoom(delta:number){apply(zoomAt(current,2**delta,{x:width/2,y:height/2},width,height));},read:()=>current};
}
