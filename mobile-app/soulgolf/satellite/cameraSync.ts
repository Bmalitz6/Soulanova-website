import type {SatelliteCamera} from './model';
import type {MapPort} from './mapControls';
// initialCamera is mount-only. Reapply the latest measured viewport on native readiness/layout, never on a pan.
export function createMeasuredCameraSync(read:()=>MapPort|null){
 let ready=false,last='',disposed=false;
 return{ready(){ready=true;},apply(camera:SatelliteCamera,width:number,height:number){if(disposed||!ready||width<100||height<100)return false;const key=JSON.stringify([camera.center.latitude,camera.center.longitude,camera.heading,camera.zoom,width,height]);if(key===last)return false;const view=read();if(!view)return false;last=key;view.animateCamera(camera,{duration:0});return true;},dispose(){disposed=true;}};
}
