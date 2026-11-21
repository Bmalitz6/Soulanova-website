import type {Club} from '../canonical/src/domain/types';
import type {createMemberBagCloud,MemberBagSnapshot} from './memberBagCloud';
type Phase='idle'|'loading'|'ready'|'saving'|'error';
// Cloud writes never become a success toast or recommendation source before independent
// readback. Only actual authenticated member carries enter the existing bag session.
export function createPersistentMemberBag(member:string,currentMember:()=>string|null,cloud:ReturnType<typeof createMemberBagCloud>,verify:()=>Promise<unknown>,publish:(clubs:Club[])=>void){
 let disposed=false,generation=0,queue=Promise.resolve(),state:{phase:Phase;revision:number|null;message:string;confirmedSave:boolean}={phase:'idle',revision:null,message:'',confirmedSave:false};const listeners=new Set<()=>void>();
 const current=()=>{if(disposed||currentMember()!==member)throw Error('Account changed.');};
 const update=(phase:Phase,revision:number|null,message='',confirmedSave=state.confirmedSave)=>{current();state={phase,revision,message,confirmedSave};for(const f of listeners)f();};
 const authenticate=async()=>{current();await verify();current();};
 const accept=(value:MemberBagSnapshot,confirmedSave=state.confirmedSave)=>{current();if(value.memberId!==member)throw Error('Account changed.');publish(value.clubs);update('ready',value.revision,'',confirmedSave);return value;};
 const work=<T,>(fn:()=>Promise<T>)=>{const op=queue.then(fn);queue=op.then(()=>{},()=>{});return op;};
 return{read:()=>state,subscribe(fn:()=>void){listeners.add(fn);return()=>listeners.delete(fn);},load(){return work(async()=>{const mine=++generation;try{await authenticate();update('loading',state.revision);const bag=await cloud.read();await authenticate();if(mine!==generation)throw Error('Bag changed.');return accept(bag,state.confirmedSave||bag.revision>0);}catch{if(!disposed&&currentMember()===member){publish([]);update('error',null,'Your saved bag could not be loaded. Try again.',false);}throw Error('Saved bag unavailable.');}});},save(clubs:Club[]){const copy=clubs.map(c=>({...c}));return work(async()=>{const mine=++generation;await authenticate();const revision=state.revision;if(revision===null||state.phase!=='ready')throw Error('Load your saved bag before saving.');update('saving',revision);try{const bag=await cloud.save(copy,revision);await authenticate();if(mine!==generation)throw Error('Bag changed.');return accept(bag,true);}catch(error){if(!disposed&&currentMember()===member)update('error',null,error instanceof Error?error.message:'Your bag was not saved.');throw error;}});},dispose(){disposed=true;generation++;cloud.dispose();listeners.clear();}};
}
