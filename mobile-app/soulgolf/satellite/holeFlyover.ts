import {distanceMeters,validCoordinate} from '../canonical/src/domain/golf';
import type {MapPoint,SatelliteCamera} from './model';
import type {OwnerExportLayout} from './ownerExportLayout';

export const HOLE_FLYOVER_DURATION_MS=7200;

export type FlyoverTrack=Readonly<{
  points:readonly MapPoint[];
  distances:readonly number[];
  length:number;
}>;
export type FlyoverCamera=Omit<SatelliteCamera,'pitch'>&{pitch:number};
export type FlyoverVisits=Readonly<{has:(key:string)=>boolean;mark:(key:string)=>void}>;
export function createFlyoverVisits():FlyoverVisits{
  const seen=new Set<string>();
  return {has:key=>seen.has(key),mark:key=>{seen.add(key);}};
}
export type FlyoverBinding=Readonly<{
  key:string;
  track:FlyoverTrack;
  visited:FlyoverVisits;
  expiresAt?:number;
  approximate?:boolean;
}>;
export type FlyoverControls=Readonly<{
  key:string;
  playing:boolean;
  play:()=>void;
  skip:()=>void;
}>;

/** Plan a camera track from supplied geometry. Its coordinates are for presentation only. */
export function planHoleFlyover(path:readonly MapPoint[]|null|undefined):FlyoverTrack|null {
  if(!path||path.length<2||path.length>4096||!path.every(point=>validCoordinate(point)&&Math.abs(point.latitude)<85))return null;
  const points:MapPoint[]=[path[0]];
  const distances=[0];
  let length=0;
  for(const point of path.slice(1)){
    const previous=points[points.length-1];
    // No wrapping across a longitude seam. A mapped hole is local.
    if(Math.abs(point.longitude-previous.longitude)>1)return null;
    const segment=distanceMeters(previous,point);
    if(segment<0.01)continue;
    length+=segment;
    if(length>1500)return null;
    points.push(point);
    distances.push(length);
  }
  if(points.length<2||length<10||distanceMeters(points[0],points[points.length-1])<10)return null;
  return {points,distances,length};
}

export function layoutFlyoverTrack(layout:OwnerExportLayout|null|undefined,hole:number,now=Date.now(),mappedGreen?:MapPoint):FlyoverTrack|null {
  if(!layout||!layout.holeNumbers?.includes(hole)||layout.ambiguousHoleNumbers?.includes(hole)||
    layout.expiresAt!==undefined&&layout.expiresAt<=now)return null;
  const track=planHoleFlyover(layout.paths?.get(hole));
  if(!track)return null;
  // When the visible aerial was acquired from a separate provider, require the same playable green.
  if(mappedGreen&&(!validCoordinate(mappedGreen)||distanceMeters(track.points[track.points.length-1],mappedGreen)>=35))return null;
  return track;
}

function pointAt(track:FlyoverTrack,distance:number):MapPoint {
  const position=Math.max(0,Math.min(track.length,distance));
  let left=1,right=track.distances.length-1;
  while(left<right){
    const middle=Math.floor((left+right)/2);
    if(track.distances[middle]<position)left=middle+1;
    else right=middle;
  }
  const start=track.points[left-1],end=track.points[left];
  const fraction=(position-track.distances[left-1])/(track.distances[left]-track.distances[left-1]);
  return {latitude:start.latitude+(end.latitude-start.latitude)*fraction,
    longitude:start.longitude+(end.longitude-start.longitude)*fraction};
}

function headingBetween(start:MapPoint,end:MapPoint):number {
  const east=(end.longitude-start.longitude)*Math.cos((start.latitude+end.latitude)*Math.PI/360);
  return (Math.atan2(east,end.latitude-start.latitude)*180/Math.PI+360)%360;
}

/** Travel by mapped distance, preserving corners and easing the camera around doglegs. */
export function flyoverCameraAt(track:FlyoverTrack,fit:SatelliteCamera,progress:number):FlyoverCamera {
  const t=Math.min(1,Math.max(0,progress));
  // Start on the tee, travel for six seconds, then hold the green before the scoring map returns.
  const travel=Math.min(1,Math.max(0,(t-0.045)/0.84));
  const eased=travel*travel*(3-2*travel);
  const distance=track.length*eased;
  const look=Math.min(30,track.length/4);
  const before=pointAt(track,distance-look),after=pointAt(track,distance+look);
  const center=pointAt(track,distance);
  const heading=distanceMeters(before,after)<0.05?fit.heading:headingBetween(before,after);
  const zoom=Math.max(16,Math.min(20.5,fit.zoom+1.45+0.8*travel-0.35*Math.sin(Math.PI*travel)));
  return {center,heading,zoom,pitch:42+8*Math.sin(Math.PI*travel),altitude:fit.altitude};
}

export type FlyoverDriver=Readonly<{
  now:()=>number;
  request:(callback:()=>void)=>number;
  cancel:(handle:number)=>void;
  apply:(camera:FlyoverCamera)=>boolean;
  restore:()=>void;
  complete:()=>void;
}>;

/** Drive native map position imperatively and bound updates to 30 Hz.
 * Native animation durations differ across iOS and Android. */
export function startHoleFlyover(track:FlyoverTrack,fit:SatelliteCamera,driver:FlyoverDriver) {
  const started=driver.now();
  let last=-Infinity,frame:number|null=null,running=true;
  function stop(restore=true){
    if(!running)return;
    running=false;
    if(frame!==null)driver.cancel(frame);
    frame=null;
    try{if(restore)driver.restore();}
    finally{driver.complete();}
  }
  function tick(){
    frame=null;
    if(!running)return;
    const elapsed=Math.max(0,driver.now()-started);
    if(elapsed>=HOLE_FLYOVER_DURATION_MS){stop();return;}
    if(elapsed-last>=32){
      last=elapsed;
      try{
        if(!driver.apply(flyoverCameraAt(track,fit,elapsed/HOLE_FLYOVER_DURATION_MS))){stop();return;}
      }catch{stop();return;}
    }
    frame=driver.request(tick);
  }
  frame=driver.request(tick);
  return {stop};
}

export function matchingFlyoverControls(binding:FlyoverBinding|undefined,controls:FlyoverControls|null) {
  return binding&&controls?.key===binding.key?controls:null;
}
