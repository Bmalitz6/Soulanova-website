import test from 'node:test';
import assert from 'node:assert/strict';
import {programVisualSource} from './support/programVisualSource.mjs';

const timerHarness=()=>{const pending=[];return{pending,setTimeout:(callback,delay)=>{const token={callback,delay};pending.push(token);return token;},setInterval:(callback,delay)=>{const token={callback,delay};pending.push(token);return token;}};};
const load=()=>programVisualSource(390,844,undefined,{timers:timerHarness()}).load('soulgolf/watchRoundDeliveryRetry.ts');
const intent=Object.freeze({memberId:'member-a',roundId:'round-a',publicId:'2XS4FGGP',roundRevision:7,courseId:'stony-ford',teeId:'white',holeNumber:1});
const flush=async()=>{for(let i=0;i<5;i++)await new Promise(resolve=>setImmediate(resolve));};
const auth=(value='auth-1',expiresAt=Date.now()+60_000)=>Object.freeze({value,expiresAt});

test('authorization starts while Watch is unreachable and delivery waits for reachability',async()=>{
 const m=load();let reachable=false,prepares=0,sends=0,status='';
 const retry=m.createWatchRoundDeliveryRetry({isReachable:async()=>reachable,prepare:async()=>{prepares++;return auth();},deliver:async()=>{sends++;return{accepted:true};},onStatus:value=>{status=value;}});
 retry.setIntent(intent);await flush();
 assert.equal(prepares,1);assert.equal(sends,0);assert.match(status,/Waiting for your Watch to reconnect/);
 assert.equal(retry.inspect().hasTimer,true);assert.equal(retry.inspect().hasIntent,true);assert.equal(retry.inspect().hasPreparedAuthorization,true);assert.equal(retry.inspect().hasCoursePayload,false);assert.equal(retry.inspect().authorizationCycles,1);
 reachable=true;retry.reachabilityChanged(true);await flush();
 assert.equal(prepares,1);assert.equal(sends,1);assert.equal(retry.inspect().hasIntent,false);assert.equal(status,'Course is ready on your Watch.');
});

test('an already-open eligible round resumes its armed handoff on foreground without another Resume action',async()=>{
 const m=load();let reachable=false,prepares=0,sends=0,status='';
 const retry=m.createWatchRoundDeliveryRetry({isReachable:async()=>reachable,prepare:async selected=>{prepares++;assert.deepEqual(selected,intent);return auth('same-round-authorization');},deliver:async(_selected,prepared)=>{sends++;assert.equal(prepared.value,'same-round-authorization');return{accepted:true};},onStatus:value=>{status=value;}});
 // Host publishes the READY round identity once when its scorecard is opened.
 retry.setIntent(intent);await flush();
 assert.equal(prepares,1);assert.equal(sends,0);assert.equal(retry.inspect().hasIntent,true);
 // iOS may suspend JS while the phone sleeps. On foreground, the existing
 // intent is pumped again; no new round selection or Resume action is needed.
 reachable=true;retry.foregrounded();await flush();
 assert.equal(prepares,1,'foreground reuses the still-valid authorization');
 assert.equal(sends,1);assert.equal(retry.inspect().hasIntent,false);
 assert.equal(status,'Course is ready on your Watch.');
});

test('foreground retries the unchanged round intent when preparation was suspended in the background',async()=>{
 const m=load();let resolveFirst,prepares=0,sends=0;
 const retry=m.createWatchRoundDeliveryRetry({isReachable:async()=>false,prepare:async()=>{
   prepares++;
   if(prepares===1)return new Promise(resolve=>{resolveFirst=resolve;});
   return auth('foreground-retry');
 },deliver:async()=>{sends++;return{accepted:true};},onStatus:()=>{}});
 retry.setIntent(intent);await flush();assert.equal(prepares,1);
 // iOS suspends the in-flight authorization while the phone is backgrounded.
 // Foregrounding marks a retry; a later identical recovered intent is a no-op.
 retry.foregrounded();
 resolveFirst({accepted:false,reason:'phone-not-foregrounded'});await flush();
 assert.equal(prepares,2,'the unchanged intent gets one bounded foreground preparation retry');
 assert.equal(sends,0,'delivery still waits for Watch reachability');
 assert.equal(retry.inspect().hasPreparedAuthorization,true);
});

test('foreground restoration waits for recovered identity before retrying the deduplicated intent',async()=>{
 const m=load();let ready=false,prepares=0;
 const retry=m.createWatchRoundDeliveryRetry({isReachable:async()=>false,prepare:async()=>{
   prepares++;
   return ready?auth('restored-identity'): {accepted:false,reason:'round-selection-mismatch'};
 },deliver:async()=>({accepted:false}),onStatus:()=>{}});
 assert.equal(retry.setIntent(intent),true);
 await flush();assert.equal(prepares,1);assert.equal(retry.inspect().authorizationCycles,1);
 // Foreground starts asynchronous encrypted-round restoration. Once that
 // restoration publishes the identity, arming the same intent is deduped;
 // only then should the coordinator spend its final bounded preparation cycle.
 ready=true;
 assert.equal(retry.setIntent(intent),false,'restored identity matches the already-armed intent');
 retry.foregrounded();
 await flush();
 assert.equal(prepares,2);
 assert.equal(retry.inspect().authorizationCycles,2);
 assert.equal(retry.inspect().hasPreparedAuthorization,true);
});

test('a late status read cannot erase a newer reachability callback',async()=>{
 const m=load();let resolveStatus,sends=0;
 const retry=m.createWatchRoundDeliveryRetry({
  isReachable:()=>new Promise(resolve=>{resolveStatus=resolve;}),
  prepare:async()=>auth(),
  deliver:async()=>{sends++;return{accepted:true};},
  onStatus:()=>{},
 });
 retry.setIntent(intent);await flush();
 // The first reachability check is waiting on native status; a delegate callback
 // reports reachable before that older status promise resolves.
 retry.reachabilityChanged(true);await flush();
 resolveStatus(false);await flush();
 assert.equal(sends,1);
 assert.equal(retry.inspect().hasIntent,false);
});

test('bounded delivery retries reuse the exact prepared authorization and acknowledge accepted/already accepted',async()=>{
 const m=load();let sends=0,status='';const timers=[];const prepared=auth('same-authorization');const references=[];
 const retry=m.createWatchRoundDeliveryRetry({isReachable:async()=>true,prepare:async()=>prepared,deliver:async(_intent,value)=>{references.push(value);sends++;return sends<3?{accepted:false,reason:'delivery-timeout'}:{accepted:true};},onStatus:value=>{status=value;},retryDelaysMs:[5,15],schedule:(callback,delay)=>{const token={callback,delay};timers.push(token);return token;},cancel:token=>{const i=timers.indexOf(token);if(i>=0)timers.splice(i,1);}});
 retry.setIntent(intent);await flush();assert.equal(sends,1);
 const firstRetry=timers.find(t=>t.delay===5);assert.ok(firstRetry);timers.splice(timers.indexOf(firstRetry),1);firstRetry.callback();await flush();assert.equal(sends,2);
 const secondRetry=timers.find(t=>t.delay===15);assert.ok(secondRetry);timers.splice(timers.indexOf(secondRetry),1);secondRetry.callback();await flush();assert.equal(sends,3);
 assert.equal(references[0],prepared);assert.equal(references[1],prepared);assert.equal(references[2],prepared);
 assert.equal(timers.length,0);assert.equal(retry.inspect().hasIntent,false);assert.equal(status,'Course is ready on your Watch.');
});

test('round/account/course/tee/revision changes invalidate prior authorization and stale replies',async()=>{
 const m=load();let resolves=[],prepares=0,sends=0;const retry=m.createWatchRoundDeliveryRetry({isReachable:async()=>true,prepare:async()=>{prepares++;return auth(`auth-${prepares}`);},deliver:async()=>{sends++;return new Promise(resolve=>resolves.push(resolve));},onStatus:()=>{}});
 retry.setIntent(intent);await flush();assert.equal(prepares,1);assert.equal(sends,1);
 retry.setIntent({...intent,roundRevision:8});await flush();assert.equal(prepares,1);assert.equal(sends,1,'stale in-flight delivery is not duplicated');
 resolves[0]({accepted:false,reason:'delivery-timeout'});await flush();assert.equal(prepares,2);assert.equal(sends,2);
 assert.equal(retry.inspect().hasIntent,true);assert.equal(retry.inspect().attempts,1);
 retry.cancel();assert.equal(retry.inspect().hasPreparedAuthorization,false);
});

test('authorization expiry triggers at most one bounded fresh authorization cycle',async()=>{
 const m=load();let clock=100,prepared=0,sends=0;const timers=[];
 const retry=m.createWatchRoundDeliveryRetry({now:()=>clock,isReachable:async()=>false,prepare:async()=>{prepared++;return auth(`auth-${prepared}`,prepared===1?150:300);},deliver:async()=>{sends++;return{accepted:false};},onStatus:()=>{},schedule:(callback,delay)=>{const token={callback,delay};timers.push(token);return token;},cancel:token=>{const i=timers.indexOf(token);if(i>=0)timers.splice(i,1);}});
 retry.setIntent(intent);await flush();assert.equal(prepared,1);assert.equal(sends,0);
 clock=151;const expiry=timers.find(t=>t.delay===50);assert.ok(expiry);expiry.callback();await flush();assert.equal(prepared,2);
 clock=301;for(const t of [...timers])if(t.delay>0)t.callback();await flush();assert.equal(prepared,2);assert.equal(sends,0);
});

test('identity, source, round-end, entitlement and changed-pair failures do not retry delivery',async()=>{
 const m=load();for(const reason of ['direct-v3-cache-or-identity-invalid','round-selection-mismatch','account-changed','source-evidence-invalid','paired-watch-changed','round-ended','entitlement-denied']){
  let sends=0;const retry=m.createWatchRoundDeliveryRetry({isReachable:async()=>true,prepare:async()=>auth(),deliver:async()=>{sends++;return{accepted:false,reason};},onStatus:()=>{},retryDelaysMs:[1]});
  retry.setIntent(intent);await flush();assert.equal(sends,1,reason);assert.equal(retry.inspect().hasIntent,false,reason);
 }
});

test('authorization and evidence failures show member-friendly status without exposing protocol codes',async()=>{
 const m=load();let status='';
 const retry=m.createWatchRoundDeliveryRetry({isReachable:async()=>false,prepare:async()=>({accepted:false,reason:'source-evidence-invalid'}),deliver:async()=>({accepted:false}),onStatus:value=>{status=value;}});
 retry.setIntent(intent);await flush();
 assert.match(status,/Course details could not be verified/);
 assert.doesNotMatch(status,/source-evidence-invalid|V3|authorization-request/);
 retry.cancel();
});

test('Build 75 regression: explicit Resume restarts preparation for the already-armed round',async()=>{
 const m=load();let prepares=0,sends=0;
 const retry=m.createWatchRoundDeliveryRetry({isReachable:async()=>false,prepare:async()=>{prepares++;return prepares===1?{accepted:false,reason:'service-unavailable'}:auth('resumed-round');},deliver:async()=>{sends++;return{accepted:true};},onStatus:()=>{}});
 retry.setIntent(intent);await flush();
 assert.equal(prepares,1);assert.equal(retry.inspect().hasPreparedAuthorization,false);
 // Build 75's Phone Scorecard Resume republishes the same identity. Previously
 // setIntent deduped it and no preparation stage followed the second arm event.
 retry.setIntent(intent);await flush();assert.equal(prepares,1,'re-publishing an unchanged intent alone remains a no-op');
 retry.resume(intent);await flush();
 assert.equal(prepares,2,'explicit Resume restarts one bounded preparation cycle');
 assert.equal(sends,0,'authorization preparation does not bypass Watch reachability');
 assert.equal(retry.inspect().hasPreparedAuthorization,true);
});

test('repeated Resume while preparation is in flight coalesces into at most one bounded retry',async()=>{
 const m=load();let resolveFirst,prepares=0;
 const retry=m.createWatchRoundDeliveryRetry({isReachable:async()=>false,prepare:async()=>{
  prepares++;
  if(prepares===1)return new Promise(resolve=>{resolveFirst=resolve;});
  return auth('coalesced-resume');
 },deliver:async()=>({accepted:false}),onStatus:()=>{}});
 retry.setIntent(intent);await flush();assert.equal(prepares,1);
 retry.resume(intent);retry.resume(intent);retry.resume(intent);
 assert.equal(prepares,1,'no second native/network operation starts while the first is in flight');
 resolveFirst({accepted:false,reason:'service-unavailable'});await flush();
 assert.equal(prepares,2,'the repeated requests coalesce into one bounded retry after settlement');
 assert.equal(retry.inspect().authorizationCycles,2);
 assert.equal(retry.inspect().hasPreparedAuthorization,true);
});

test('each later explicit Resume starts a fresh bounded cycle after a prior terminal failure',async()=>{
 const m=load();let prepares=0;
 const retry=m.createWatchRoundDeliveryRetry({isReachable:async()=>false,prepare:async()=>{prepares++;return{accepted:false,reason:'service-unavailable'};},deliver:async()=>({accepted:false}),onStatus:()=>{}});
 retry.setIntent(intent);await flush();assert.equal(prepares,1);
 retry.resume(intent);await flush();assert.equal(prepares,2,'explicit Resume restarts preparation after the earlier terminal failure');
 assert.equal(retry.inspect().authorizationCycles,1,'new user action starts within a fresh bounded cycle');
 retry.resume(intent);await flush();assert.equal(prepares,3,'a later explicit user Resume can retry after that cycle terminates');
 assert.equal(retry.inspect().authorizationCycles,1);
});

test('malformed intent is rejected; invalidation cancels delivery and authorization expiry timers',async()=>{
 const m=load();let prepares=0,sends=0,status='';const retry=m.createWatchRoundDeliveryRetry({isReachable:async()=>true,prepare:async()=>{prepares++;return auth();},deliver:async()=>{sends++;return{accepted:true};},onStatus:value=>{status=value;}});
 assert.equal(m.isValidWatchRoundDeliveryIntent({...intent,roundRevision:-1}),false);
 assert.throws(()=>retry.setIntent({...intent,roundRevision:-1}));status='Sync this round to your account before connecting Apple Watch.';retry.setIntent(null);retry.foregrounded();await flush();assert.equal(prepares,0);assert.equal(sends,0);assert.equal(status,'Sync this round to your account before connecting Apple Watch.');
});

test('a real reconnect allows one additional bounded burst after challenge transport failures',async()=>{
 const m=load();let sends=0;
 const retry=m.createWatchRoundDeliveryRetry({isReachable:async()=>true,prepare:async()=>auth(),
  deliver:async()=>{sends++;return{accepted:false,reason:'watch-challenge-unavailable'};},
  maxDeliveryAttempts:1,onStatus:()=>{}});
 retry.reachabilityChanged(true);
 retry.setIntent(intent);await flush();
 assert.equal(sends,1);
 retry.reachabilityChanged(true);await flush();
 assert.equal(sends,1,'duplicate status does not restart an exhausted transfer');
 retry.reachabilityChanged(false);retry.reachabilityChanged(true);await flush();
 assert.equal(sends,2);
 retry.reachabilityChanged(false);retry.reachabilityChanged(true);await flush();
 assert.equal(sends,2,'additional reconnects cannot trigger unlimited retries');
});

test('foreground retries a still-authorized round after the delivery budget was exhausted in the background',async()=>{
 const m=load();let sends=0;
 const retry=m.createWatchRoundDeliveryRetry({
  isReachable:async()=>true,maxDeliveryAttempts:1,prepare:async()=>auth(),
  deliver:async()=>({accepted:++sends===2}),onStatus:()=>{},
 });
 retry.setIntent(intent);await flush();
 assert.equal(sends,1);
 assert.equal(retry.inspect().hasIntent,true);
 retry.foregrounded();await flush();
 assert.equal(sends,2);
 assert.equal(retry.inspect().hasIntent,false);
});

test('a reachable Watch retries immediately instead of waiting for the previous retry timer',async()=>{
 const m=load();let sends=0;
 const retry=m.createWatchRoundDeliveryRetry({
  isReachable:async()=>true,prepare:async()=>auth(),
  deliver:async()=>({accepted:++sends===2}),onStatus:()=>{},
 });
 retry.reachabilityChanged(true);
 retry.setIntent(intent);await flush();
 assert.equal(sends,1);
 assert.equal(retry.inspect().hasTimer,true);
 retry.reachabilityChanged(false);
 retry.reachabilityChanged(true);await flush();
 assert.equal(sends,2);
 assert.equal(retry.inspect().hasIntent,false);
});
