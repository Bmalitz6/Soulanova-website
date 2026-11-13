// Session-only synthetic interaction helpers. Never reads device GPS, storage or provider data.
import type {Fix} from '../domain/types.ts';
import type {DocumentedScoringHole} from '../domain/strackaDocumented.ts';
export type DemoGPSState='ready'|'stale'|'inaccurate'|'unavailable';
export function syntheticFix(hole:DocumentedScoringHole|undefined,state:DemoGPSState,now:number):Fix|null{
 const point=hole?.points.find(p=>p.field==='teeGPSCoordinate');
 if(!point||state==='unavailable')return null;
 return{...point.coordinate,accuracy:state==='inaccurate'?75:5,timestamp:state==='stale'?now-60000:now};
}
