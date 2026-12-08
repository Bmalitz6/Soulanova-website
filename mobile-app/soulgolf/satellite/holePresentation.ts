import type {MapPoint} from './model';
import type {CompleteHoleView} from '../completeCourse/session';
import {completeRanges} from '../completeCourse/session';
import {distanceMeters,fixIssue} from '../canonical/src/domain/golf';
import type {Fix} from '../canonical/src/domain/types';
import {fitSatelliteCamera,fitTeeToGreenCamera} from './model';
export function holeCamera(hole:CompleteHoleView|null,width:number,height:number){
 if(!hole)return null;const core=hole.chains.filter(c=>['FairwayTrace','GreenTrace','TeeboxTrace'].includes(c.kind)),points=[...(core.length?core:hole.chains).flatMap(c=>[...c.points]),...(hole.tee?[hole.tee]:[]),...(hole.green?[hole.green]:[])];
 return hole.tee&&hole.green?fitTeeToGreenCamera(points,hole.tee,hole.green,width,height):points.length>=2?fitSatelliteCamera(points,width,height):null;
}
/** Fit the verified projection for this course without using it as a target. */
export function verifiedCourseOverviewCamera(
 selected:CompleteHoleView|null,readHole:((n:number)=>CompleteHoleView|null)|undefined,width:number,height:number,now=Date.now(),
){
 if(!selected||selected.courseId===null||selected.displayUntil<=now)return null;
 const holes=readHole?selected.holeNumbers.map(readHole):[selected];
 let count=0,west=Infinity,east=-Infinity,south=Infinity,north=-Infinity;
 const add=(point:MapPoint)=>{
  if(!Number.isFinite(point.latitude)||!Number.isFinite(point.longitude)||Math.abs(point.latitude)>85||Math.abs(point.longitude)>180)return;
  count++;
  west=Math.min(west,point.longitude);east=Math.max(east,point.longitude);
  south=Math.min(south,point.latitude);north=Math.max(north,point.latitude);
 };
 for(const hole of holes){
  if(!hole||hole.publicId!==selected.publicId||hole.courseId!==selected.courseId||hole.displayUntil<=now)continue;
  for(const chain of hole.chains)for(const point of chain.points)add(point);
  if(hole.tee)add(hole.tee);
  if(hole.green)add(hole.green);
 }
 return count>=2?fitSatelliteCamera([{longitude:west,latitude:south},{longitude:east,latitude:north}],width,height):null;
}
// Shared local measurement engine: origin is explicit and must retain its UI provenance.
export function holePointDistances(hole:CompleteHoleView|null,position:MapPoint|null,now=Date.now()){
 if(!hole||hole.displayUntil<=now||!position||!Number.isFinite(position.latitude)||!Number.isFinite(position.longitude)||!hole.targets.length)return[];
 return hole.targets.filter(t=>!['tee','tee-reference'].includes(t.role)).flatMap(t=>{const meters=distanceMeters(position,t.point);return meters<=2000?[{role:t.role,meters,yards:meters/0.9144}]:[];});
}
export function holeDistances(hole:CompleteHoleView|null,fix:Fix|null,preview:boolean,now=Date.now()){
 if(!hole||hole.displayUntil<=now)return{mode:'unavailable' as const,ranges:[],position:null};
 if(!preview){const usable=fix&&!fixIssue(fix,now);return{mode:usable?'live' as const:'unavailable' as const,ranges:completeRanges(hole,fix,now),position:usable?fix:null};}
 if(!hole.tee)return{mode:'unavailable' as const,ranges:[],position:null};
 return{mode:'preview' as const,position:hole.tee,ranges:hole.targets.filter(t=>!['tee','tee-reference'].includes(t.role)).flatMap(t=>{const meters=distanceMeters(hole.tee!,t.point);return meters<=2000?[{role:t.role,meters,yards:meters/0.9144}]:[];})};
}
export const targetLabel=(role:string)=>({'green-front':'Front','green-center':'Center','green-back':'Back','green-reference':'Green reference','approach':'Approach','approach-reference':'Approach'} as Record<string,string>)[role]??null;
// Frame the verified active hole in the available thumbnail aspect ratio.
export function holeThumbnailCamera(hole:CompleteHoleView|null,width:number,height:number){
 if(!hole||width<56||height<48)return null;
 if(height>width)return holeCamera(hole,width*2,height*2);
 const points=[...hole.chains.flatMap(c=>[...c.points]),...(hole.tee?[hole.tee]:[]),...(hole.green?[hole.green]:[])];
 if(hole.tee&&hole.green){const camera=fitTeeToGreenCamera(points,hole.tee,hole.green,height*2,width*2);return camera?{...camera,zoom:Math.max(3,camera.zoom-1),heading:(camera.heading+270)%360}:null;}
 const camera=points.length>=2?fitSatelliteCamera(points,width*2,height*2):null;return camera?{...camera,zoom:Math.max(3,camera.zoom-1)}:null;
}
