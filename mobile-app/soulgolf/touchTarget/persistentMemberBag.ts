import type {Club} from '../canonical/src/domain/types';
import type {createMemberBagCloud,MemberBagSnapshot} from './memberBagCloud';
type Phase='idle'|'loading'|'ready'|'saving'|'error';
// Cloud writes never become a success toast or recommendation source before independent
// readback. Only actual authenticated member carries enter the existing bag session.
export function createPersistentMemberBag(member:string,currentMember:()=>string|null,cloud:ReturnType<typeof createMemberBagCloud>,publish:(clubs:Club[])=>void){
 let disposed=false,generation=0,queue=Promise.resolve(),lastConfirmedClubs:Club[]=[],state:{phase:Phase;revision:number|null;message:string;confirmedSave:boolean}={phase:'idle',revision:null,message:'',confirmedSave:false};const listeners=new Set<()=>void>();
 const current=()=>{if(disposed||currentMember()!==member)throw Error('Account changed.');};
 const update=(phase:Phase,revision:number|null,message='',confirmedSave=state.confirmedSave)=>{current();state={phase,revision,message,confirmedSave};for(const f of listeners)f();};
 // The authenticated RPC is the authority for bag reads and writes: Postgres
 // derives the member from auth.uid(), checks All Access, and the response is
 // bound to this member below. Avoid a separate remote auth.getUser() gate
 // before the RPC; it can fail independently and prevent the authoritative
 // request from ever reaching the service.
 const authenticate=()=>current();
 const accept=(value:MemberBagSnapshot,confirmedSave=state.confirmedSave)=>{current();if(value.memberId!==member)throw Error('Account changed.');lastConfirmedClubs=value.clubs.map(club=>({...club}));publish(lastConfirmedClubs.map(club=>({...club})));update('ready',value.revision,'',confirmedSave);return value;};
 const work=<T,>(fn:()=>Promise<T>)=>{const op=queue.then(fn);queue=op.then(()=>{},()=>{});return op;};
 return{read:()=>state,subscribe(fn:()=>void){listeners.add(fn);return()=>listeners.delete(fn);},load(){return work(async()=>{const mine=++generation;try{await authenticate();update('loading',state.revision);const bag=await cloud.read();await authenticate();if(mine!==generation)throw Error('Bag changed.');return accept(bag,state.confirmedSave||bag.revision>0);}catch{if(!disposed&&currentMember()===member){publish(lastConfirmedClubs.map(club=>({...club})));/* Keep the last confirmed revision. A later save uses it as a compare-and-swap token, so a stale screen cannot overwrite a newer bag. */update('error',state.revision,'Your saved bag could not be loaded. Try again.',state.confirmedSave);}throw Error('Saved bag unavailable.');}});},save(clubs:Club[]){const copy=clubs.map(c=>({...c}));return work(async()=>{const mine=++generation;await authenticate();const revision=state.revision;if(revision===null)throw Error('Load your saved bag before saving.');/* A previously confirmed snapshot remains writable after a transient read failure only through the server revision check. The server rejects stale edits instead of replacing another device’s newer data. */update('saving',revision);try{const bag=await cloud.save(copy,revision);await authenticate();if(mine!==generation)throw Error('Bag changed.');return accept(bag,true);}catch(error){if(!disposed&&currentMember()===member)update('error',revision,error instanceof Error?error.message:'Your bag was not saved.');throw error;}});},dispose(){disposed=true;generation++;cloud.dispose();listeners.clear();}};
}
