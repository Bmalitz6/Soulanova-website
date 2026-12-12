import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Buffer} from 'node:buffer';
import ts from 'typescript';
async function load(name){return import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(fs.readFileSync(new URL('../soulgolf/'+name+'.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));}
const {createGolfAuthBoundary,createGolfGPSAdapter}=await load('integration');
const {createGolfPermissionAdapter}=await load('permissions');
const {createGolfNavigation}=await load('navigation');
const {createSoulGolfMemberStorage,LEGACY_GOLF_KEYS}=await load('memberStorage');
test('assembled synthetic host seams preserve member bag isolation, foreground GPS ownership and logout cleanup',async()=>{
 const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';let member={id:A},held=false,starts=0,prompts=0;const data=new Map();
 const disk={getItem:async key=>data.get(key)??null,setItem:async(key,value)=>{data.set(key,value);}};
 function mount(id){const auth=createGolfAuthBoundary({getUser:async()=>({data:{user:member}})},id,()=>member?.id===id);const storage=createSoulGolfMemberStorage(disk,{memberId:id,verifyMember:()=>auth.verify(),isCurrent:()=>auth.isCurrent()});auth.onInvalidate(()=>storage.invalidate());const gps=createGolfGPSAdapter({auth,controller:{async start(){starts++;},stop(){},dispose(){}},acquire:()=>{if(held)return null;held=true;return()=>{held=false;};}});const permission=createGolfPermissionAdapter({auth,api:{current:async()=>({status:'undetermined',canAskAgain:true}),request:async()=>{prompts++;return{status:'granted',canAskAgain:true};}}});const nav=createGolfNavigation({auth,gps,permission,privateBetaEnabled:()=>true,resetCanonicalState(){},onExit(){}});return{auth,storage,nav};}
 const a=mount(A);let b;
 try{await a.nav.verify();await a.nav.open('courses');await a.nav.selectCourse({id:'DEMO-NORTH',name:'Fictional North',source:'synthetic',expiresAt:Date.now()+60000});await a.nav.open('bag');await a.storage.setItem(LEGACY_GOLF_KEYS[0],'A synthetic bag');await a.nav.visibility({focused:true,foreground:true});await a.nav.open('gps');assert.equal(prompts,0);await a.nav.enableGPS();assert.equal(prompts,1);assert.equal(starts,1);assert.equal(held,true);await a.nav.visibility({focused:true,foreground:false});assert.equal(held,false);member={id:B};a.auth.authChanged(member);assert.equal(a.nav.getSnapshot().selected,null);assert.equal(a.nav.getSnapshot().memberReady,false);await assert.rejects(a.storage.getItem(LEGACY_GOLF_KEYS[0]));b=mount(B);await b.nav.verify();await b.nav.open('bag');assert.equal(await b.storage.getItem(LEGACY_GOLF_KEYS[0]),null);await b.storage.setItem(LEGACY_GOLF_KEYS[0],'B synthetic bag');member=null;b.auth.authChanged(null);assert.equal(b.nav.getSnapshot().view,'entry');assert.equal(await b.nav.open('bag'),false);await assert.rejects(b.storage.getItem(LEGACY_GOLF_KEYS[0]));assert.equal(held,false);assert.equal(data.size,2);}finally{a.nav.dispose();b?.nav.dispose();}
});
