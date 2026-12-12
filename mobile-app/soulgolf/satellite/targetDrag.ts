import type {MapPoint} from './model';
import {validTouchPoint} from '../touchTarget/model';
type XY={x:number;y:number};
// The map camera is locked before the first movement. Late native projection replies cannot
// reposition a released target or a target from a different hole/account.
export function createTargetDrag(port:{coordinate:(point:XY)=>Promise<MapPoint>;choose:(p:MapPoint)=>void;lock:(value:boolean)=>void;size:()=>{width:number;height:number}}){
 let active=false,ticket=0,gesture=0,applied=0,anchor:XY|null=null;
 return{begin(point:XY){if(![point.x,point.y].every(Number.isFinite))return false;active=true;anchor={...point};gesture++;port.lock(true);return true;},async move(dx:number,dy:number){if(!active||!anchor||![dx,dy].every(Number.isFinite))return;const mine=++ticket,currentGesture=gesture,{width,height}=port.size(),point={x:Math.min(width,Math.max(0,anchor.x+dx)),y:Math.min(height,Math.max(0,anchor.y+dy))};try{const coordinate=await port.coordinate(point);if(active&&currentGesture===gesture&&mine>applied&&validTouchPoint(coordinate)){applied=mine;port.choose(coordinate);}}catch{/* Keep last verified target; no fabricated coordinate fallback. */}},end(){active=false;anchor=null;gesture++;port.lock(false);},active:()=>active};
}
