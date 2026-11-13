import test from 'node:test';
import assert from 'node:assert/strict';
import {readForCurrentFreestyleMember,restoredFreestyleUser,FreestyleSignInRequired} from '../freestylePersistence.ts';
import {insertSoulWalkOnce} from '../soulwalkPersistence.ts';

test('Freestyle waits for persisted session restoration before verifying the user',async()=>{
 let release;let verified=false;
 const restored=new Promise(resolve=>{release=resolve;});
 const result=restoredFreestyleUser({getSession:()=>restored,getUser:async()=>{verified=true;return {data:{user:{id:'owner'}},error:null};}});
 await Promise.resolve();assert.equal(verified,false);
 release({data:{session:{user:{id:'owner'}}},error:null});
 assert.deepEqual(await result,{id:'owner'});
});

test('missing and expired sessions request sign-in without an insert or invented identity',async()=>{
 let calls=0;
 await assert.rejects(restoredFreestyleUser({getSession:async()=>({data:{session:null},error:null}),getUser:async()=>{calls++;}}),FreestyleSignInRequired);
 assert.equal(calls,0);
 await assert.rejects(restoredFreestyleUser({getSession:async()=>({data:{session:{user:{id:'owner'}}},error:null}),getUser:async()=>({data:{user:null},error:{status:401}})}),FreestyleSignInRequired);
});

test('transient authentication network failures do not masquerade as missing sessions',async()=>{
 const failure=new TypeError('Network request failed');
 await assert.rejects(restoredFreestyleUser({getSession:async()=>({data:{session:{user:{id:'owner'}}},error:null}),getUser:async()=>({data:{user:null},error:failure})}),error=>error===failure);
});

test('history results from a previous member are discarded after an account switch',async()=>{
 let current=true,finish;
 const pending=new Promise(resolve=>{finish=resolve;});
 const read=readForCurrentFreestyleMember(()=>current,()=>pending);
 current=false;
 finish([{id:'account-a-row',user_id:'account-a'}]);
 assert.equal(await read,null);
});

test('history results remain available while the same member request is current',async()=>{
 const rows=[{id:'account-a-row',user_id:'account-a'}];
 assert.deepEqual(await readForCurrentFreestyleMember(()=>true,async()=>rows),rows);
});

test('same Freestyle ID recovers a committed insert after a lost response without duplicates',async()=>{
 const row={id:'walk-id',user_id:'owner',activity_type:'walk',duration_seconds:67,steps:200,distance_miles:0.02,distance_source:'gps'};
 const stored=new Map();let calls=0;
 const api={currentUser:async()=>({id:'owner'}),insert:async value=>{
  calls++;
  if(stored.has(value.id))return {error:{code:'23505'}};
  stored.set(value.id,{...value});throw new TypeError('Network response lost');
 },findById:async id=>stored.get(id)};
 await assert.rejects(insertSoulWalkOnce(row,'owner',api));
 await insertSoulWalkOnce(row,'owner',api);
 assert.equal(calls,2);assert.equal(stored.size,1);assert.deepEqual(stored.get(row.id),row);
 await assert.rejects(insertSoulWalkOnce(row,'owner',{...api,currentUser:async()=>({id:'other'})}),/account changed/);
 assert.equal(calls,2);
});

test('a payload claiming another member is rejected before the insert port is called',async()=>{
 let inserts=0;
 const row={id:'spoofed-walk',user_id:'account-b',activity_type:'walk',duration_seconds:60,steps:10,distance_miles:null,distance_source:'none'};
 const api={currentUser:async()=>({id:'account-a'}),insert:async()=>{inserts++;return {error:null};},findById:async()=>null};
 await assert.rejects(insertSoulWalkOnce(row,'account-a',api),/account changed/i);
 assert.equal(inserts,0);
});
