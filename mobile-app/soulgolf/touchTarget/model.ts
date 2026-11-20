import {distanceMeters,fixIssue,recommend,validCoordinate} from '../canonical/src/domain/golf';
import type {Club,Fix} from '../canonical/src/domain/types';
import type {MapPoint} from '../satellite/model';
export type TargetReference=Readonly<{tee:MapPoint|null;green:MapPoint|null;expiresAt:number}>;
export function validTouchPoint(point:unknown):point is MapPoint{return validCoordinate(point)&&Math.abs(point.latitude)<85;}
// A user-selected point is NOT a provider target, hazard, pin or certified green center.
// All ranges are horizontal great-circle estimates, with explicit origin provenance.
export function touchMeasurements({point,live,fix,reference,clubs,now=Date.now()}:{point:MapPoint|null;live:boolean;fix:Fix|null;reference:TargetReference|null;clubs:readonly Club[];now?:number}){
 const empty={origin:'unavailable' as 'live'|'tee-preview'|'unavailable',toTargetYards:null as number|null,toGreenReferenceYards:null as number|null,club:null as ReturnType<typeof recommend>,issue:''};
 if(!point||!validTouchPoint(point)||!Number.isFinite(now))return empty;
 const current=reference&&Number.isFinite(reference.expiresAt)&&reference.expiresAt>now?reference:null;
 const green=current?.green&&validTouchPoint(current.green)?current.green:null;
 const remaining=green?distanceMeters(point,green)/.9144:null;
 let origin:MapPoint|null=null,kind:'live'|'tee-preview'|'unavailable'='unavailable',issue='';
 if(live){issue=fixIssue(fix,now)??'';if(!issue&&fix){origin=fix;kind='live';}}
 else if(current?.tee&&validTouchPoint(current.tee)){origin=current.tee;kind='tee-preview';}else issue='A verified tee preview is unavailable.';
 if(!origin)return{...empty,toGreenReferenceYards:remaining,issue};
 const yards=distanceMeters(origin,point)/.9144;
 const remote=kind==='live'&&!!current&&[current.tee,current.green].filter((p):p is MapPoint=>!!p&&validTouchPoint(p)).length>0&&Math.min(...[current.tee,current.green].filter((p):p is MapPoint=>!!p&&validTouchPoint(p)).map(p=>distanceMeters(origin!,p)))>2000;
 return{origin:kind,toTargetYards:yards,toGreenReferenceYards:remaining,club:remote?null:recommend([...clubs],yards),issue:remote?'Remote GPS position · club estimate withheld.':issue};
}
