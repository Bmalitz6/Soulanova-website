// Synthetic host-contract harness. No real auth, device APIs, credentials or provider I/O.
import fs from 'node:fs';
import {Buffer} from 'node:buffer';
import ts from 'typescript';
async function load(name){const source=fs.readFileSync(new URL('../../soulgolf/'+name+'.ts',import.meta.url),'utf8');return import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));}
const {createGolfAuthBoundary,createGolfGPSAdapter}=await load('integration');
const {createGolfPermissionAdapter}=await load('permissions');
const {createGolfNavigation}=await load('navigation');
const {createSoulGolfMemberStorage,LEGACY_GOLF_KEYS}=await load('memberStorage');
const {prepareSoulGolfProgramOrder,SOULGOLF_PROGRAM_ENTRY}=await load('programOrder');
export function createSyntheticGolfHost(){
 let member=null,current=null,owner=null,beta=true,permission='granted',prompts=0,starts=0,exits=0,revision=0;
 const memory=new Map();
 const storageAPI={getItem:async key=>memory.get(key)??null,setItem:async(key,value)=>{memory.set(key,value);}};
 function logout(){member=null;revision++;if(current){current.auth.authChanged(null);current.nav.dispose();current.storage.invalidate();current=null;}}
 function login(id){logout();member={id};const expected=revision;const auth=createGolfAuthBoundary({getUser:async()=>({data:{user:member}})},id,()=>revision===expected&&member?.id===id);const storage=createSoulGolfMemberStorage(storageAPI,{memberId:id,verifyMember:()=>auth.verify(),isCurrent:()=>auth.isCurrent()});auth.onInvalidate(()=>storage.invalidate());const gps=createGolfGPSAdapter({auth,controller:{async start(){starts++;},stop(){},dispose(){}},acquire:()=>{if(owner)return null;owner='golf';return()=>{if(owner==='golf')owner=null;};}});const permissions=createGolfPermissionAdapter({auth,api:{current:async()=>({status:permission,canAskAgain:permission!=='denied'}),request:async()=>{prompts++;return{status:permission,canAskAgain:permission!=='denied'};}}});const nav=createGolfNavigation({auth,gps,permission:permissions,privateBetaEnabled:()=>beta,resetCanonicalState(){},onExit(){exits++;}});current={auth,storage,nav,permissions};return current;}
 return {login,logout,dispose:logout,setBeta:value=>{beta=value;},setPermission:value=>{permission=value;},holdWalk(){if(owner)throw Error('Location already owned');owner='walk';},releaseWalk(){if(owner==='walk')owner=null;},snapshot:()=>({owner,prompts,starts,exits,entries:memory.size}),bagKey:LEGACY_GOLF_KEYS[0],programs(cards){return prepareSoulGolfProgramOrder(cards,{...SOULGOLF_PROGRAM_ENTRY,onOpen:()=>current?.nav.verify()??Promise.resolve(false)},card=>card.title);}};
}
