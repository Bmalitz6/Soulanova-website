import {distanceMeters,fixIssue} from '../canonical/src/domain/golf';
import type {Fix} from '../canonical/src/domain/types';
import type {CompleteHoleView} from '../completeCourse/session';
// Customer play mode is independent of the location request: unsuitable GPS always falls back to verified tee preview.
export function playingOrigin(hole:CompleteHoleView|null,fix:Fix|null,requestLive:boolean,now=Date.now()){
 const current=!!hole&&hole.displayUntil>now,refs=current?[hole.tee,hole.green].filter(p=>p!==null):[];
 const live=current&&requestLive&&!!fix&&!fixIssue(fix,now)&&refs.length>0&&Math.min(...refs.map(p=>distanceMeters(fix!,p)))<=2000;
 const remote=current&&requestLive&&!!fix&&!fixIssue(fix,now)&&refs.length>0&&Math.min(...refs.map(p=>distanceMeters(fix!,p)))>2000;
 return{remote,mode:live?'live' as const:current&&hole.tee?'preview' as const:'unavailable' as const,position:live?fix:current?hole.tee:null,fix:live?fix:null};
}
