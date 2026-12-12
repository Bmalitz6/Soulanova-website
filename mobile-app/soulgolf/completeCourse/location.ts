import type {Fix} from '../canonical/src/domain/types';
import {fixIssue} from '../canonical/src/domain/golf';
// Borrow the existing host's exclusive foreground lease for ONE fix; never start a parallel GPS feed.
export function createCourseFix(options:{verify:()=>Promise<unknown>;current:()=>boolean;prepare:()=>Promise<boolean>;acquire:()=>null|(()=>void);permission:()=>Promise<{status:string}>;position:()=>Promise<{coords:{latitude:number;longitude:number;accuracy:number|null};timestamp:number;mocked?:boolean}>;now?:()=>number}){
 return async(signal?:AbortSignal):Promise<Fix>=>{
  let cancelled=false;const check=()=>{if(cancelled||signal?.aborted||!options.current())throw Error('Return to your selected course.');};check();await options.verify();check();
  if(!await options.prepare())throw Error('Location is in use by another activity. Your walk remains active.');check();const release=options.acquire();if(!release)throw Error('Location is in use by another activity.');
  let timer:ReturnType<typeof setTimeout>|undefined,rejectAbort:()=>void=()=>{};
  try{const aborted=new Promise<never>((_,reject)=>{rejectAbort=()=>{cancelled=true;reject(Error('Location request cancelled.'));};signal?.addEventListener('abort',rejectAbort,{once:true});timer=setTimeout(()=>{cancelled=true;reject(Error('Location took too long. Try again in open sky.'));},12000);});
   const run=async()=>{const permission=await options.permission();check();if(permission.status!=='granted')throw Error('Allow location to see a target distance.');const value=await options.position();check();await options.verify();check();const fix:Fix={...value.coords,timestamp:value.timestamp,mocked:value.mocked};const issue=fixIssue(fix,(options.now??Date.now)());if(issue)throw Error(issue);return fix;};
   return await Promise.race([run(),aborted]);
  }finally{cancelled=true;clearTimeout(timer);signal?.removeEventListener('abort',rejectAbort);release();}
 };
}
