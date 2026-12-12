import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Buffer} from 'node:buffer';
import ts from 'typescript';
async function load(name){return import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(fs.readFileSync(new URL('../soulgolf/'+name+'.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));}
const {createOwnerGolfRoute}=await load('hostRoute'),{createGolfAuthBoundary}=await load('integration');
const A='11111111-1111-4111-8111-111111111111';
function fixture(){let id=A,enabled=false,owner=null,opens=0,backs=0;const auth=createGolfAuthBoundary({getUser:async()=>({data:{user:id?{id}:null}})},A,()=>id===A);const route=createOwnerGolfRoute({auth,enabled:()=>enabled,ownerMemberId:()=>owner,currentMemberId:()=>id,onOpen(){opens++;},onBack(){backs++;}});return{auth,route,enable(){enabled=true;owner=A;},switch(){id='22222222-2222-4222-8222-222222222222';auth.authChanged({id});},counts:()=>({opens,backs})};}
test('private Golf route is default-off and requires exact verified owner without altering other routes',async()=>{const f=fixture();try{assert.equal(await f.route.open(),false);f.enable();assert.equal(await f.route.open(),true);assert.deepEqual(f.counts(),{opens:1,backs:0});f.route.back();assert.equal(f.counts().backs,1);}finally{f.route.dispose();}});
test('account switch returns from Golf and prevents reopening from previous member',async()=>{const f=fixture();try{f.enable();await f.route.open();f.switch();assert.equal(await f.route.open(),false);assert.equal(f.counts().backs,1);assert.equal(f.counts().opens,1);}finally{f.route.dispose();}});
test('Back or disposal rejects a late successful route verification',async()=>{let resolve;let opens=0;const auth=createGolfAuthBoundary({getUser:()=>new Promise(r=>resolve=r)},A,()=>true);const route=createOwnerGolfRoute({auth,enabled:()=>true,ownerMemberId:()=>A,currentMemberId:()=>A,onOpen(){opens++;},onBack(){}});const pending=route.open();route.back();resolve({data:{user:{id:A}}});assert.equal(await pending,false);assert.equal(opens,0);route.dispose();assert.equal(await route.open(),false);});

test('failed Golf verification never navigates away from an unrelated active host screen',async()=>{let backs=0;const auth=createGolfAuthBoundary({getUser:async()=>({data:{user:null}})},A,()=>true);const route=createOwnerGolfRoute({auth,enabled:()=>true,ownerMemberId:()=>A,currentMemberId:()=>A,onOpen(){assert.fail('No verified member');},onBack(){backs++;}});assert.equal(await route.open(),false);assert.equal(backs,0);route.dispose();});
