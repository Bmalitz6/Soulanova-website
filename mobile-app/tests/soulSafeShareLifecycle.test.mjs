import test from 'node:test';
import assert from 'node:assert/strict';
import {restoreSoulSafeShare,stopSoulSafeShare} from '../soulsafeShareLifecycle.ts';

const live={id:'share-1',share_token:'token-private',expires_at:'2026-11-10T13:00:00.000Z'};
const fixedNow=()=>Date.parse('2026-11-10T12:00:00.000Z');

test('no stored SoulSafe session completes without requiring Supabase or warning about sharing',async()=>{
 let revocations=0,clears=0;
 const result=await stopSoulSafeShare({load:async()=>null,revoke:async()=>{revocations++;return 'revoked'},clear:async()=>{clears++},now:fixedNow});
 assert.equal(result,'none');assert.equal(revocations,0);assert.equal(clears,0);
});

test('active sharing clears its local marker only after the server confirms revocation',async()=>{
 const calls=[];
 const result=await stopSoulSafeShare({load:async()=>live,revoke:async(id,at)=>{calls.push([id,at]);return 'revoked'},clear:async()=>calls.push('clear'),now:fixedNow});
 assert.equal(result,'stopped');assert.deepEqual(calls,[['share-1','2026-11-10T12:00:00.000Z'],'clear']);
});

test('failed revocation retains the local session and reports that stop was not confirmed',async()=>{
 let cleared=false;
 await assert.rejects(stopSoulSafeShare({load:async()=>live,revoke:async()=>{throw new TypeError('offline')},clear:async()=>{cleared=true},now:fixedNow}),/offline/);
 assert.equal(cleared,false);
});

test('a server response that still shows active or cannot be verified keeps the local session',async()=>{
 for(const outcome of ['still-active','unverified']){
  let cleared=false;
  await assert.rejects(stopSoulSafeShare({load:async()=>live,revoke:async()=>outcome,clear:async()=>{cleared=true},now:fixedNow}));
  assert.equal(cleared,false);
 }
});

test('an offline completion with a stored live session does not discard the session marker',async()=>{
 let cleared=false;
 await assert.rejects(stopSoulSafeShare({load:async()=>live,revoke:async()=>{throw Error('account connection unavailable')},clear:async()=>{cleared=true},now:fixedNow}),/account connection unavailable/);
 assert.equal(cleared,false);
});

test('an expired share is cleared locally without claiming a server revocation',async()=>{
 let revoked=false,cleared=false;
 const result=await stopSoulSafeShare({load:async()=>({...live,expires_at:'2026-11-10T11:59:00.000Z'}),revoke:async()=>{revoked=true;return 'revoked'},clear:async()=>{cleared=true},now:fixedNow});
 assert.equal(result,'expired');assert.equal(revoked,false);assert.equal(cleared,true);
});

test('app recovery restores active member sharing and clears stale local state after a successful empty read',async()=>{
 const events=[];
 const restored=await restoreSoulSafeShare({findActive:async()=>live,cache:async value=>events.push(['cache',value.id]),clear:async()=>events.push('clear'),now:fixedNow});
 assert.equal(restored?.id,'share-1');assert.deepEqual(events,[['cache','share-1']]);
 const empty=await restoreSoulSafeShare({findActive:async()=>null,cache:async()=>events.push('unexpected-cache'),clear:async()=>events.push('clear'),now:fixedNow});
 assert.equal(empty,null);assert.equal(events.at(-1),'clear');
});

test('SoulSafe sharing is opt-in, and Finish checks local session state before Supabase availability',async()=>{
 const ui=(await import('node:fs')).readFileSync(new URL('../SoulSafe.tsx',import.meta.url),'utf8');
 const adapter=(await import('node:fs')).readFileSync(new URL('../soulsafeBackground.ts',import.meta.url),'utf8');
 assert.match(ui,/useState<LiveSession\|null>\(null\)/);
 assert.match(ui,/startLive\(\)[^\n]*Start Live Sharing \(2 hours max\)/);
 assert.doesNotMatch(ui,/useEffect\([\s\S]{0,500}startLive\(\)/);
 assert.ok(adapter.indexOf('const raw=await AsyncStorage.getItem(KEY);if(!raw)return null')<adapter.indexOf('if(!supabase)throw Error('));
 assert.match(adapter,/\.select\('id,ended_at,expires_at'\)/);
});
