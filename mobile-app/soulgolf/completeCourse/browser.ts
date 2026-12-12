import {readNines} from '../courseCache/nines';
import type {CompleteCourseSession,CompleteHoleView} from './session';
// Bounded projections of the SAME authorized RAM response. No acquisition, disk cache or new deadline.
export function createCourseBrowser(source:CompleteCourseSession,visible:()=>boolean){
 const rows=new Map<number,CompleteHoleView>(),listeners=new Set<()=>void>();let syncing=false,disposed=false,selection='';
 const sync=()=>{if(syncing||disposed)return;syncing=true;let restore:number|null=null;try{const initial=source.read();if(!initial){rows.clear();selection='';return;}const key=JSON.stringify([initial.courseId,initial.teeId,initial.fetchedAt,initial.displayUntil,readNines(initial)?.selected??null]);if(key===selection&&rows.size===initial.holeNumbers.length)return;rows.clear();selection=key;restore=(source as CompleteCourseSession&{readHole?:unknown}).readHole?null:initial.holeNumber;
  // Only the existing local selection changes; isolate an unavailable row and restore in finally.
  for(const n of initial.holeNumbers.slice(0,18)){try{const direct=(source as CompleteCourseSession&{readHole?:(n:number)=>CompleteHoleView|null}).readHole;if(direct){const row=direct(n);if(row)rows.set(n,row);continue;}if(source.selectHole(n)){const row=source.read();if(row)rows.set(n,row);}}catch{/* No invented substitute for an unavailable row. */}}
 }finally{try{if(restore!==null)source.selectHole(restore);if(!source.read()){rows.clear();selection='';}}catch{rows.clear();selection='';}finally{syncing=false;for(const fn of listeners)fn();}}};
 const stop=source.subscribe(sync);sync();
 const read=()=>{const value=source.read();return !disposed&&visible()?value:null;};
 return{...source,read,subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};},readHole(n:number){if(!read())return null;return rows.get(n)??null;},dispose(){if(disposed)return;disposed=true;stop();rows.clear();source.dispose();for(const fn of listeners)fn();listeners.clear();}};
}
