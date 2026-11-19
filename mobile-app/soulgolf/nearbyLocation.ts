// One-shot foreground discovery only: no tracking, storage, Watch updates or background task.
import {validCoordinate} from './canonical/src/domain/golf';
type Fix={coords:{latitude:number;longitude:number;accuracy:number|null};timestamp:number;mocked?:boolean;discoverySource?:'last-known'|'current'};
export function createNearbyLocation(options:{verify:()=>Promise<unknown>;current:()=>boolean;prepare:()=>Promise<boolean>;acquire:()=>null|(()=>void);permission:()=>Promise<{status:string}>;position:()=>Promise<Fix>;now?:()=>number}){
 return async(signal?:AbortSignal,timing?:(stage:'positionMs'|'permissionMs'|'fixAgeMs'|'lastKnownUsed',value:number)=>void)=>{
  const check=()=>{if(signal?.aborted||!options.current())throw Error('Nearby search cancelled. Return to Tee Times and try again.');};
  check();await options.verify();check();
  if(!await options.prepare())throw Error('Location is in use or unavailable. Keep your walk active and search by city or ZIP.');check();
  const release=options.acquire();if(!release)throw Error('Location is in use. Search by city or ZIP.');
  try{
   let p:{status:string};const permissionStart=Date.now();try{p=await options.permission();}catch{throw Error('Location permission could not be checked. Use city or ZIP.');}finally{timing?.('permissionMs',Math.max(0,Date.now()-permissionStart));}check();
   if(p.status!=='granted')throw Error('Location permission was not granted. Search by city or ZIP instead.');
   let fix:Fix;const positionStart=Date.now();try{fix=await options.position();}catch{throw Error('Could not determine your location. Use city or ZIP.');}finally{timing?.('positionMs',Math.max(0,Date.now()-positionStart));}check();await options.verify();check();const now=(options.now??Date.now)();
   if(!validCoordinate(fix.coords)||fix.mocked===true||!Number.isFinite(fix.timestamp)||fix.timestamp>now+2000||now-fix.timestamp>60000||fix.coords.accuracy===null||!Number.isFinite(fix.coords.accuracy)||fix.coords.accuracy<0||fix.coords.accuracy>1000)throw Error('A recent reliable location is unavailable. Search by city or ZIP.');
   timing?.('fixAgeMs',Math.max(0,now-fix.timestamp));timing?.('lastKnownUsed',fix.discoverySource==='last-known'?1:0);
   return{latitude:fix.coords.latitude,longitude:fix.coords.longitude};
  }finally{release();}
 };
}
