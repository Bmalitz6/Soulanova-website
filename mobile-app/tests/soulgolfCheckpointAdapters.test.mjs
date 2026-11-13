import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Buffer} from 'node:buffer';
import ts from 'typescript';
function js(name){return ts.transpileModule(fs.readFileSync(new URL('../soulgolf/'+name+'.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;}
const uri=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const source=js('hostCheckpoint').replace("from './integration'",'from '+JSON.stringify(uri(js('integration'))));
const {createCheckpointGolfAuth,createCheckpointGolfLocationLease}=await import(uri(source));
const A='11111111-1111-4111-8111-111111111111';
function fixture(){let member={id:A},callback,unsubscribed=0;const client={auth:{getUser:async()=>({data:{user:member}}),onAuthStateChange(fn){callback=fn;return{data:{subscription:{unsubscribe(){unsubscribed++;}}}};}}};return{client,current:()=>member?.id??null,event(event,user){member=user;callback(event,user?{user}:null);},unsubscribed:()=>unsubscribed};}
test('checkpoint adapter uses verified client and preserves same-account token refresh',async()=>{const f=fixture(),adapter=createCheckpointGolfAuth(f.client,A,f.current);try{await adapter.boundary.verify();f.event('TOKEN_REFRESHED',{id:A});await adapter.boundary.verify();assert.equal(adapter.boundary.isCurrent(),true);}finally{adapter.dispose();}adapter.dispose();assert.equal(f.unsubscribed(),1);});
test('checkpoint adapter invalidates on logout/identity change without token access',async()=>{for(const user of [null,{id:'22222222-2222-4222-8222-222222222222'}]){const f=fixture(),adapter=createCheckpointGolfAuth(f.client,A,f.current);await adapter.boundary.verify();f.event(user?'SIGNED_IN':'SIGNED_OUT',user);await assert.rejects(adapter.boundary.verify());adapter.dispose();assert.equal(f.unsubscribed(),1);}});
test('checkpoint lease denies background/occupied host and releases once',()=>{let active=false,busy=false,releases=0,calls=0;const acquire=createCheckpointGolfLocationLease({isForegroundActive:()=>active,acquireGolfForeground(){calls++;if(busy)return null;busy=true;return()=>{busy=false;releases++;};}});assert.equal(acquire(),null);assert.equal(calls,0);active=true;busy=true;assert.equal(acquire(),null);busy=false;const release=acquire();assert.equal(typeof release,'function');assert.equal(acquire(),null);release();release();assert.equal(releases,1);});
