import type {Club} from '../canonical/src/domain/types';
// Existing Development bag behavior remains session-only. This seam shares actual member-entered
// distances across Golf routes without pretending the separate cloud migration has been activated.
export function createMemberBagSession(member:string,currentMember:()=>string|null){
 if(!member)throw Error('A member is required.');
 let clubs:Club[]=emptyBag,disposed=false;const listeners=new Set<()=>void>();
 const clear=()=>{clubs=emptyBag;for(const fn of listeners)fn();};
 return{read:()=>!disposed&&currentMember()===member?clubs:emptyBag,subscribe(fn:()=>void){listeners.add(fn);return()=>listeners.delete(fn);},
  save(next:Club[]){if(disposed||currentMember()!==member)throw Error('Member changed.');if(next.length>14||new Set(next.map(c=>c.id)).size!==next.length||next.some(c=>!c.id||!c.name.trim()||c.carryYards!==null&&(!Number.isFinite(c.carryYards)||c.carryYards<=0||c.carryYards>400)))throw Error('Check your club distances.');clubs=next.map(c=>Object.freeze({...c}));Object.freeze(clubs);for(const fn of listeners)fn();},clear,dispose(){clear();disposed=true;listeners.clear();}};
}
const emptyBag:Club[]=[];Object.freeze(emptyBag);
