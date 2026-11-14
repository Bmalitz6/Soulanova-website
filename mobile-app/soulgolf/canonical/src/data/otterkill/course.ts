import type {Course,Round} from '../../domain/types.ts';
import {reviewedOtterkill} from '../courseIdentity.ts';
export const OTTERKILL_LOCAL_ID='owner-export:otterkill:10916';
export function supportsOtterkill(course:Course){return reviewedOtterkill(course)&&(!course.osmRef||(course.osmRef.type==='way'&&course.osmRef.id===296970960))&&(!course.location||(course.location.latitude>=41.44&&course.location.latitude<=41.49&&course.location.longitude>=-74.26&&course.location.longitude<=-74.20));}
export const offlineOtterkill:Course={id:OTTERKILL_LOCAL_ID,name:'Otterkill Country Club',city:'Campbell Hall',state:'NY',postalCode:'10916',holeCount:18,holes:Array.from({length:18},(_,i)=>({number:i+1,features:[]})),tees:[],source:'Owner-exported FairwayMapper / OpenStreetMap geometry; ODbL. Source tee scorecard unavailable.',factsNote:'Export par/stroke index appear on maps; scoring par requires independently verified course scorecard fields.',demo:false};
export function mappedOtterkill(course:Course):Course{if(!supportsOtterkill(course))return course;return{...course,holeCount:18,holes:Array.from({length:18},(_,i)=>course.holes.find(h=>h.number===i+1)??{number:i+1,features:[]})};}
export function activeMapCount(round:Round|null,course:Course,fallback:9|18):9|18{return round&&round.courseId===course.id&&round.demo===course.demo?round.scores.length===9?9:18:fallback;}
