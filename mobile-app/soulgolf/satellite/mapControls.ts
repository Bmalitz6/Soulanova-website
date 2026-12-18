import type {MapPoint,SatelliteCamera} from './model';
import type {FlyoverCamera} from './holeFlyover';
export type MapPort={getCamera:()=>Promise<{zoom?:number}>;animateCamera:(camera:Partial<SatelliteCamera>,options:{duration:number})=>void;setCamera?:(camera:FlyoverCamera)=>void};
export function createMapControls(read:()=>MapPort|null,fit:SatelliteCamera){return{
 fit(){read()?.animateCamera(fit,{duration:200});},
 center(point:MapPoint){read()?.animateCamera({center:point},{duration:200});},
 async zoom(delta:number){const view=read();if(!view||!Number.isFinite(delta)||Math.abs(delta)>2)return;try{const current=await view.getCamera();if(read()!==view||current.zoom===undefined||!Number.isFinite(current.zoom))return;view.animateCamera({zoom:Math.min(21,Math.max(3,current.zoom+delta))},{duration:150});}catch{/* Native map may have unmounted; never retry a course request. */}}
 };}
export type NativeSatelliteControls=ReturnType<typeof createMapControls>;
export type SatelliteControls=Pick<NativeSatelliteControls,'fit'|'zoom'>;
