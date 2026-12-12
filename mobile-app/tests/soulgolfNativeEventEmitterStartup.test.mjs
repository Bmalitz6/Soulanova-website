import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const native=fs.readFileSync(new URL('../ios/mobileapp/SoulWalkWatchConnectivityModule.swift',import.meta.url),'utf8');
const host=fs.readFileSync(new URL('../soulgolf/SoulGolfHostScreen.tsx',import.meta.url),'utf8');

test('Watch listener startup does not synchronously emit from the void TurboModule hook',()=>{
 const start=native.slice(native.indexOf('override func startObserving()'),native.indexOf('override func stopObserving()'));
 assert.match(start,/setHasListeners\(true\)/);
 assert.match(start,/DispatchQueue\.main\.async/);
 assert.ok(start.indexOf('DispatchQueue.main.async')<start.indexOf('publishStatus()'));
 assert.ok(start.indexOf('DispatchQueue.main.async')<start.indexOf('sendEvent(withName:'));
 assert.match(start,/guard let self, self\.hasListeners else \{ return \}/);
 assert.match(native,/private func setHasListeners\(_ value: Bool\)/,'listener state is synchronized across the TurboModule and main queues');
});

test('SoulGolf queries Watch status independently, so deferred initial events do not block an empty member launch',()=>{
 const hostEffect=host.slice(host.indexOf('const subscription=subscribeWatchWorkout'),host.indexOf('return()=>{subscription();appState.remove();watchRoundRetry.cancel();}',host.indexOf('const subscription=subscribeWatchWorkout')));
 assert.match(hostEffect,/subscribeWatchWorkout/);
 assert.match(hostEffect,/readWatchConnection\(\)\.then/);
 assert.match(hostEffect,/restoreWatchRoundIntent\('host-ready'\)/);
 assert.match(hostEffect,/catch\(\(\)=>\{\}\)/);
});
