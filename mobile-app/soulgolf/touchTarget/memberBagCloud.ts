import type {Club} from '../canonical/src/domain/types';
type Result={data:unknown;error:{code?:string}|null};
type RPC=(name:'soulgolf_get_bag'|'soulgolf_save_bag',args?:{p_clubs:Club[];p_expected_revision:number})=>PromiseLike<Result>;
export type MemberBagSnapshot={schemaVersion:1;memberId:string;revision:number;clubs:Club[]};
export type MemberBagSource={
 read:()=>Promise<MemberBagSnapshot>;
 save:(clubs:Club[],expectedRevision:number)=>Promise<MemberBagSnapshot>;
 dispose:()=>void;
};
export function validateMemberClubs(value:unknown):Club[]{
 if(!Array.isArray(value)||value.length>14)throw Error('Check your golf bag.');
 const clubs=value.map((c:unknown)=>{if(!c||typeof c!=='object'||Array.isArray(c))throw Error('Check your golf bag.');const o=c as Record<string,unknown>;if(Object.keys(o).length!==3||Object.keys(o).some(k=>!['id','name','carryYards'].includes(k))||typeof o.id!=='string'||!o.id.trim()||o.id.length>100||typeof o.name!=='string'||!o.name.trim()||o.name.length>100||o.carryYards!==null&&(typeof o.carryYards!=='number'||!Number.isFinite(o.carryYards)||o.carryYards<=0||o.carryYards>400||Math.abs(o.carryYards*100-Math.round(o.carryYards*100))>1e-7))throw Error('Check your club distances.');return{id:o.id,name:o.name,carryYards:o.carryYards} as Club;});
 if(new Set(clubs.map(c=>c.id)).size!==clubs.length)throw Error('Duplicate club.');return clubs;
}
export function validateMemberBagSnapshot(value:unknown,member:string):MemberBagSnapshot{if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Saved bag could not be verified.');const o=value as Record<string,unknown>;if(Object.keys(o).length!==4||Object.keys(o).some(k=>!['schemaVersion','memberId','revision','clubs'].includes(k))||o.schemaVersion!==1||o.memberId!==member||!Number.isSafeInteger(o.revision)||Number(o.revision)<0)throw Error('Saved bag could not be verified.');return{schemaVersion:1,memberId:member,revision:Number(o.revision),clubs:validateMemberClubs(o.clubs)};}
const sameClubs=(a:Club[],b:Club[])=>JSON.stringify(a.map(c=>[c.id,c.name,c.carryYards]))===JSON.stringify(b.map(c=>[c.id,c.name,c.carryYards]));
// Uses the reviewed Development RPCs. Auth.uid() on the server supplies identity;
// member IDs and privileged credentials are never RPC arguments.
export function createMemberBagCloud(member:string,currentMember:()=>string|null,rpc:RPC):MemberBagSource{
 if(!member)throw Error('Sign in to save your bag.');let disposed=false,queue=Promise.resolve();
 const current=()=>{if(disposed||currentMember()!==member)throw Error('Account changed.');};
 const call=async(name:Parameters<RPC>[0],args?:Parameters<RPC>[1])=>{current();const result=await rpc(name,args);current();if(result.error){if(result.error.code==='40001')throw Error('Your bag changed on another device. Reload it before saving.');throw Error('Your bag could not be saved or loaded.');}return validateMemberBagSnapshot(result.data,member);};
 return{read:()=>call('soulgolf_get_bag'),save(clubs:Club[],expectedRevision:number){current();const next=validateMemberClubs(clubs);if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0||expectedRevision>=Number.MAX_SAFE_INTEGER)throw Error('Reload your bag before saving.');const op=queue.then(async()=>{current();const saved=await call('soulgolf_save_bag',{p_clubs:next,p_expected_revision:expectedRevision});if(saved.revision!==expectedRevision+1||!sameClubs(saved.clubs,next))throw Error('Saved bag could not be verified.');const loaded=await call('soulgolf_get_bag');if(loaded.revision!==saved.revision||!sameClubs(loaded.clubs,saved.clubs))throw Error('Your bag changed before confirmation. Reload it.');return loaded;});queue=op.then(()=>{},()=>{});return op;},dispose(){disposed=true;}};
}
