import {fittedTransform,mapTransform,zoomAt,type MapTransform} from './model';
export type Touch=Readonly<{pageX:number;pageY:number}>;
// Gesture state belongs to this view only; no native GPS, data storage, network or global state.
export function createGeographicInteraction(width:number,height:number,commit:(t:MapTransform)=>void){
 let current=fittedTransform,start=current,span:number|null=null,count=0,dx0=0,dy0=0;
 const apply=(next:MapTransform)=>{if(current.scale!==next.scale||current.x!==next.x||current.y!==next.y){current=next;commit(next);}};
 const separation=(touches:readonly Touch[])=>touches.length>=2?Math.hypot(touches[1].pageX-touches[0].pageX,touches[1].pageY-touches[0].pageY):null;
 const begin=(touches:readonly Touch[],dx=0,dy=0)=>{start=current;span=separation(touches);count=touches.length;dx0=dx;dy0=dy;};
 return{begin,move(touches:readonly Touch[],dx:number,dy:number){if(touches.length!==count){begin(touches,dx,dy);return;}if(touches.length>=2&&span){const next=separation(touches);if(next)apply(zoomAt(start,next/span,{x:width/2,y:height/2},width,height));}else apply(mapTransform({...start,x:start.x+dx-dx0,y:start.y+dy-dy0},width,height));},fit(){apply(fittedTransform);},zoom(delta:number){apply(zoomAt(current,2**delta,{x:width/2,y:height/2},width,height));},read:()=>current};
}
