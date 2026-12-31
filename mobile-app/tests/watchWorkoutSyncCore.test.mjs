import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {acquireWatchStart,decideWatchWorkoutCommand,isLiveWatchWorkout,isValidWatchWorkoutSnapshot,isWatchWorkoutCommandAcknowledged,normalizeWatchWorkoutSnapshot,reconcilePhoneWatchSnapshot,shouldAcceptWatchWorkoutSnapshot,watchCanLaunchMirroredWorkout,watchCanResumeConfirmedSession,watchCanStartFromPhone,watchConnectionMessage,watchConnectionPhase,watchStartShouldBeBlocked} from '../watchWorkoutSyncCore.ts';

const status={supported:true,activated:true,paired:true,appInstalled:true,reachable:true};
const snapshot=(changes={})=>({sessionId:'a1234567-1234-4234-9234-123456789abc',revision:1,state:'active',origin:'watch',startedAt:'2026-11-09T12:00:00.000Z',seconds:4,steps:8,miles:0.01,heartRate:90,activeCalories:2,status:'Workout recording',updatedAt:'2026-11-09T12:00:04.000Z',...changes});

test('iPhone start requires an activated, paired, installed and reachable Watch app',()=>{
 assert.equal(watchCanStartFromPhone(status),true);
 for(const key of Object.keys(status))assert.equal(watchCanStartFromPhone({...status,[key]:false}),false,key);
 assert.match(watchConnectionMessage({...status,reachable:false}),/not currently reachable/);
});

test('HealthKit Watch launch needs a paired installed Watch but not WatchConnectivity reachability',()=>{
 assert.equal(watchCanLaunchMirroredWorkout({...status,reachable:false}),true);
 assert.equal(watchCanLaunchMirroredWorkout({...status,activated:false,reachable:false}),true);
 assert.equal(watchCanLaunchMirroredWorkout({...status,paired:false}),false);
 assert.equal(watchCanLaunchMirroredWorkout({...status,appInstalled:false}),false);
});

test('Watch status moves through connecting, connected and unavailable on disconnect/reconnect',()=>{
 assert.equal(watchConnectionPhase({...status,activated:false}), 'connecting');
 assert.equal(watchConnectionPhase(status), 'connected');
 assert.equal(watchConnectionPhase({...status,reachable:false}), 'unavailable');
 assert.equal(watchConnectionPhase(status), 'connected');
});

test('paired and installed but unreachable Watch is classified unavailable with a precise reason',()=>{
 const disconnected={...status,reachable:false};
 assert.equal(watchConnectionPhase(disconnected),'unavailable');
 assert.match(watchConnectionMessage(disconnected),/not currently reachable/);
});

test('unactivated WatchConnectivity session remains connecting until activation is retried',()=>{
 const inactive={...status,activated:false,activationState:'notActivated'};
 assert.equal(watchConnectionPhase(inactive),'connecting');
 assert.equal(watchStartShouldBeBlocked(watchConnectionPhase(inactive),false),true);
 assert.equal(watchStartShouldBeBlocked(watchConnectionPhase(status),false),false);
});

test('Watch app activates connectivity before awaiting HealthKit workout recovery',()=>{
 const source=readFileSync(new URL('../../watchos/SoulWalkWatchView.swift',import.meta.url),'utf8');
 const transport=readFileSync(new URL('../../watchos/SoulWalkWatchConnectivity.swift',import.meta.url),'utf8');
 const startup=source.match(/\.task\s*\{([\s\S]*?)\n\s*\}/)?.[1];
 assert.ok(startup,'Watch app startup task exists');
 assert.ok(startup.indexOf('SoulWalkWatchConnectivity.shared.activate()')>=0);
 assert.ok(startup.indexOf('SoulWalkWatchConnectivity.shared.activate()')<startup.indexOf('await workout.recoverIfNeeded()'));
 assert.match(transport,/if session\.activationState == \.activated \{ publishSnapshot\(\) \}/);
 assert.match(transport,/func session\(_ session: WCSession, activationDidCompleteWith[\s\S]*?publishSnapshot\(\)/);
});

test('stale Watch reachability is shown as connecting until refreshed',()=>{
 assert.equal(watchConnectionPhase(status,{updatedAt:1000,now:12000}), 'connecting');
 assert.equal(watchConnectionPhase(status,{updatedAt:11_000,now:12_000}), 'connected');
});

test('Retry presents connecting while a fresh native status check is in progress',()=>{
 assert.equal(watchConnectionPhase({...status,reachable:false},{retrying:true}), 'connecting');
 assert.equal(watchConnectionPhase({...status,reachable:false}), 'unavailable');
});

test('synced Start stays blocked through disconnect, stale status and unresolved failure, then unlocks after reconnect',()=>{
 assert.equal(watchStartShouldBeBlocked(watchConnectionPhase({...status,reachable:false}),false),true);
 assert.equal(watchStartShouldBeBlocked(watchConnectionPhase(status,{updatedAt:1000,now:12000}),false),true);
 assert.equal(watchStartShouldBeBlocked(watchConnectionPhase(status),true),true);
 assert.equal(watchStartShouldBeBlocked(watchConnectionPhase(status),false),false);
});

test('repeated Start taps cannot acquire a second pending Watch command',()=>{
 const lock={current:false};
 assert.equal(acquireWatchStart(lock),true);
 assert.equal(acquireWatchStart(lock),false);
 lock.current=false;
 assert.equal(acquireWatchStart(lock),true);
});

test('Watch start and live metrics become the phone snapshot and newer revisions replace older data',()=>{
 const first=snapshot();const next=snapshot({revision:2,seconds:7,steps:14,heartRate:94});
 assert.equal(isValidWatchWorkoutSnapshot(first),true);
 assert.equal(isLiveWatchWorkout(first),true);
 assert.equal(shouldAcceptWatchWorkoutSnapshot(null,first),true);
 assert.equal(shouldAcceptWatchWorkoutSnapshot(first,next),true);
 assert.equal(shouldAcceptWatchWorkoutSnapshot(next,first),false);
});

test('legacy Watch origin is normalized before the JavaScript bridge validates and forwards it',()=>{
 const legacy=snapshot({origin:'apple-watch'});
 assert.equal(isValidWatchWorkoutSnapshot(legacy),false);
 const normalized=normalizeWatchWorkoutSnapshot(legacy);
 assert.equal(isValidWatchWorkoutSnapshot(normalized),true);
 assert.equal(normalized.origin,'watch');
 const bridge=readFileSync(new URL('../watchWorkoutBridge.ts',import.meta.url),'utf8');
 assert.match(bridge,/normalizeWatchWorkoutSnapshot\(item\.snapshot\)/);
 assert.match(bridge,/listener\(\{type:'snapshot',snapshot\}\)/);
});

test('iPhone start waits for matching Watch Active, then recovers from a lost acknowledgment without another Start',()=>{
 const id=snapshot().sessionId;
 const starting=snapshot({state:'starting'});
 const active=snapshot({state:'active',seconds:8});
 assert.equal(reconcilePhoneWatchSnapshot(id,id,starting).action,'wait');
 const recovered=reconcilePhoneWatchSnapshot(id,id,active);
 assert.equal(recovered.action,'start');
 assert.equal(recovered.sessionId,id);
 assert.equal(recovered.snapshot.seconds,8);
});

test('delayed active snapshot promotes only its matching pending Watch session',()=>{
 const id=snapshot().sessionId;
 const wrong='b1234567-1234-4234-9234-123456789abc';
 assert.equal(reconcilePhoneWatchSnapshot(id,id,snapshot({sessionId:wrong,state:'active'})).action,'ignore');
 assert.equal(reconcilePhoneWatchSnapshot(id,id,snapshot({state:'active'})).action,'start');
});

test('Watch snapshots keep iPhone Pause, Resume and Finish controls aligned to HealthKit state',()=>{
 const id=snapshot().sessionId;
 assert.equal(reconcilePhoneWatchSnapshot(id,null,snapshot({state:'paused'})).action,'pause');
 assert.equal(reconcilePhoneWatchSnapshot(id,null,snapshot({state:'active'})).action,'start');
 assert.equal(reconcilePhoneWatchSnapshot(id,null,snapshot({state:'pausing'})).action,'wait');
 assert.equal(reconcilePhoneWatchSnapshot(id,null,snapshot({state:'resuming'})).action,'wait');
 assert.equal(reconcilePhoneWatchSnapshot(id,id,snapshot({state:'completed'})).action,'finish');
 assert.equal(reconcilePhoneWatchSnapshot(id,id,snapshot({state:'finishing'})).action,'wait');
});

test('Resume remains available for the matching confirmed paused session while interactive reachability is down',()=>{
 const paused=snapshot({state:'paused'});
 assert.equal(watchCanResumeConfirmedSession({...status,reachable:false},paused,paused.sessionId),true);
 assert.equal(watchCanResumeConfirmedSession({...status,paired:false},paused,paused.sessionId),false);
 assert.equal(watchCanResumeConfirmedSession(status,snapshot({state:'active'}),paused.sessionId),false);
});

test('Watch-origin Finish reconciles an iPhone session whose Start acknowledgment was lost',()=>{
 const id=snapshot().sessionId;
 const result=reconcilePhoneWatchSnapshot('b1234567-1234-4234-9234-123456789abc',id,snapshot({state:'completed',origin:'watch'}));
 assert.equal(result.action,'finish');
 assert.equal(result.sessionId,id);
});

test('an independent Watch-origin workout can be adopted on an idle iPhone screen',()=>{
 const result=reconcilePhoneWatchSnapshot('b1234567-1234-4234-9234-123456789abc',null,snapshot({state:'active',origin:'watch'}),true);
 assert.equal(result.action,'start');
 assert.equal(result.sessionId,snapshot().sessionId);
});

test('an explicitly requested HealthKit Watch launch may adopt the Watch-issued session ID',()=>{
 const phoneRequest='b1234567-1234-4234-9234-123456789abc';
 const watchSession=snapshot({origin:'iphone',state:'active'});
 const result=reconcilePhoneWatchSnapshot(phoneRequest,phoneRequest,watchSession);
 assert.equal(result.action,'start');
 assert.equal(result.sessionId,watchSession.sessionId);
 assert.equal(reconcilePhoneWatchSnapshot(phoneRequest,phoneRequest,snapshot({origin:'watch',state:'active'})).action,'ignore');
});

test('FreeWalk starts its timer before optional motion and GPS permission prompts',()=>{
 const source=readFileSync(new URL('../FreeWalkScreen.tsx',import.meta.url),'utf8');
 const begin=source.match(/const beginPhoneTracking=async\(watchSeconds=0\)=>\{([\s\S]*?)\n \};/)?.[1];
 assert.ok(begin,'phone tracking startup exists');
 assert.match(begin,/start\(watchSeconds\)[\s\S]*?preparePhoneSteps\(\)/);
 assert.match(begin,/start\(watchSeconds\)[\s\S]*?requestRoutePermission\(\)/);
 assert.match(begin,/await beginGps\(id\)[\s\S]*?startLocationUpdatesAsync\(GPS_TASK/);
 assert.match(source,/pendingWatchSession\.current=walkId\.current;watchWaitStartedAt\.current=Date\.now\(\);watchWaitTimedOut\.current=false;watchStartingRef\.current=true;setWatchStarting\(true\)/);
 assert.match(source,/reconcilePhoneWatchSnapshot\(walkId\.current,pendingWatchSession\.current/);
 assert.match(source,/watchStartBlocked&&!confirmedWatchResume/);
 assert.match(source,/watchSnapshot\?\.sessionId===walkId\.current&&watchSnapshot\.state==='paused'/);
 assert.match(source,/launchMirroredWatchWorkout\(activityRef\.current\)/);
 assert.match(source,/sendMirroredWorkoutCommand\('resume'/);
});

test('phone Pause does not diverge locally when the Watch has not acknowledged it',()=>{
 const source=readFileSync(new URL('../FreeWalkScreen.tsx',import.meta.url),'utf8');
 const pause=source.match(/const gpsPause=async\(\)=>\{([\s\S]*?)\n \};/)?.[1];
 assert.ok(pause,'Watch-aware pause action exists');
 assert.match(pause,/result\.status!=='acknowledged'.*return/s);
 assert.ok(pause.indexOf("result.status!=='acknowledged'")<pause.lastIndexOf('pause()'));
});

test('phone Finish waits for Watch acknowledgment and Watch-origin completion marks the phone activity done',()=>{
 const source=readFileSync(new URL('../FreeWalkScreen.tsx',import.meta.url),'utf8');
 const finish=source.match(/const gpsFinish=async\(\)=>\{([\s\S]*?)\n const gpsReset=/)?.[1];
 assert.ok(finish,'Watch-aware finish action exists');
 assert.match(finish,/result\.status!=='acknowledged'[\s\S]*?await finishActivity\(walkId.current\)/);
 assert.match(source,/if\(decision\.action!=='finish'\)return[\s\S]*?finishActivity\(decision\.sessionId,decision\.snapshot\.seconds,decision\.snapshot\.steps\)/);
 const settle=source.match(/async function finishActivity\(([\s\S]*?)\n const retryWatch=/)?.[1];
 assert.ok(settle,'both paths use the same completion handler');
 assert.match(settle,/if\(finishLock\.current===sessionId.*\)return/);
 assert.match(settle,/await finishRoute\(sessionId\)[\s\S]*?setDone\(true\)/);
});

test('a reconnect cannot replace an active session with stale state from another workout',()=>{
 const active=snapshot();
 assert.equal(shouldAcceptWatchWorkoutSnapshot(active,snapshot({sessionId:'b1234567-1234-4234-9234-123456789abc',revision:1})),false);
 assert.equal(shouldAcceptWatchWorkoutSnapshot(snapshot({state:'completed'}),snapshot({sessionId:'b1234567-1234-4234-9234-123456789abc',revision:1})),true);
});

test('a fresh Watch process revision is accepted for a new session after the prior workout completed',()=>{
 const prior=snapshot({revision:9876,state:'completed'});
 const freshWatchSession=snapshot({sessionId:'b1234567-1234-4234-9234-123456789abc',revision:1,state:'starting',startedAt:'2026-11-09T12:05:00.000Z'});
 assert.equal(shouldAcceptWatchWorkoutSnapshot(prior,freshWatchSession),true);
 assert.equal(shouldAcceptWatchWorkoutSnapshot(snapshot({revision:9876,state:'active'}),freshWatchSession),false);
});

test('native Watch receiver compares revisions per session, dispatches interactive events on main, and acknowledges acceptance',()=>{
 const source=readFileSync(new URL('../ios/mobileapp/SoulWalkWatchConnectivityModule.swift',import.meta.url),'utf8');
 assert.match(source,/revisionsBySession\[id\]/);
 assert.match(source,/Task \{ @MainActor in\s*let accepted = self\.receive\(message, transport: "message"\)/);
 assert.match(source,/replyHandler\(\["accepted": accepted\]\)/);
 assert.match(source,/reason=stale-revision/);
 assert.match(source,/reason=another-session-active/);
});

test('native accepted Watch snapshots can be read after a missed React Native event',()=>{
 const native=readFileSync(new URL('../ios/mobileapp/SoulWalkWatchConnectivityModule.swift',import.meta.url),'utf8');
 const bridge=readFileSync(new URL('../ios/mobileapp/SoulWalkWatchConnectivityBridge.m',import.meta.url),'utf8');
 const js=readFileSync(new URL('../watchWorkoutBridge.ts',import.meta.url),'utf8');
 assert.match(native,/func readLatestSnapshot[\s\S]*?"snapshot"[\s\S]*?"receipt"/);
 assert.match(native,/"outcome": hasListeners \? "emitted" : "cached"/);
 assert.match(bridge,/RCT_EXTERN_METHOD\(readLatestSnapshot:/);
 assert.match(js,/javascriptValidation:result\.snapshot==null\?'no-snapshot':valid\?'accepted':'rejected'/);
});

test('an accepted Start reply snapshot is reconciled and pending recovery reads cache without issuing another Start',()=>{
 const source=readFileSync(new URL('../FreeWalkScreen.tsx',import.meta.url),'utf8');
 assert.match(source,/if\(isConfirmedWatchResume&&result\.snapshot\)watchSnapshotHandler\.current\(result\.snapshot\)/);
 assert.match(source,/if\(!watchStartingRef\.current\|\|AppState\.currentState!=='active'\|\|!pendingWatchSession\.current\)return;[\s\S]*?void readLatestWatchSnapshot\(\)/);
 assert.match(source,/setInterval\(\(\)=>\{if\(AppState\.currentState==='active'\).*recoverPendingSnapshot\(\)/s);
 assert.match(source,/snapshot\.revision<=priorRevision\.revision/);
 assert.doesNotMatch(source.match(/const recoverPendingSnapshot=\(\)=>\{([\s\S]*?)\n  refresh\(\);/)?.[1]??'',/sendWatchWorkoutCommand/);
 assert.match(source,/elapsed>=20_000[\s\S]*?do not tap Start again/);
 const recovery=source.match(/const recoverPendingSnapshot=\(\)=>\{([\s\S]*?)\n  refresh\(\);/)?.[1]??'';
 assert.ok(recovery.indexOf('Date.now()-startedAt>=20_000')<recovery.indexOf('readLatestWatchSnapshot()'),'native snapshot polling stops after the bounded recovery window');
 const retry=source.match(/const retryWatch=async\(\)=>\{([\s\S]*?)\n \};/)?.[1]??'';
 assert.match(retry,/readLatestWatchSnapshot\(\)/);
 assert.doesNotMatch(retry,/sendWatchWorkoutCommand/);
});

test('HealthKit mirroring is registered at iPhone launch and Watch remains the sole workout writer',()=>{
 const app=readFileSync(new URL('../ios/mobileapp/AppDelegate.swift',import.meta.url),'utf8');
 const mirror=readFileSync(new URL('../ios/mobileapp/SoulWalkWorkoutMirror.swift',import.meta.url),'utf8');
 const watch=readFileSync(new URL('../../watchos/SoulWalkWatchView.swift',import.meta.url),'utf8');
 const connectivity=readFileSync(new URL('../../watchos/SoulWalkWatchConnectivity.swift',import.meta.url),'utf8');
 assert.ok(app.indexOf('installHandler()')<app.indexOf('let delegate = ReactNativeDelegate()'));
 assert.match(mirror,/workoutSessionMirroringStartHandler/);
 assert.match(mirror,/startWatchApp\(with: configuration\)/);
 assert.match(mirror,/session\.pause\(\)/);
 assert.match(mirror,/session\.resume\(\)/);
 assert.match(mirror,/sendToRemoteWorkoutSession\(data: data\)/);
 assert.match(mirror,/didDisconnectFromRemoteDeviceWithError/);
 assert.match(watch,/startMirroringToCompanionDevice\(\)/);
 assert.match(watch,/finishFromMirroredCommand/);
 assert.match(watch,/finishWorkout/);
 assert.match(connectivity,/sendMirrorPayload\(\["type": "snapshot"/);
 assert.match(connectivity,/mirrorCommandSequence/);
});

test('native receipt diagnostics identify delivery boundary without exposing session IDs or health metrics',()=>{
 const source=readFileSync(new URL('../ios/mobileapp/SoulWalkWatchConnectivityModule.swift',import.meta.url),'utf8');
 assert.match(source,/lastSnapshotReceipt = \["outcome": "rejected", "reason": "stale-revision"/);
 assert.match(source,/lastSnapshotReceipt = \["outcome": hasListeners \? "emitted" : "cached"/);
 assert.doesNotMatch(source,/lastSnapshotReceipt[^\n]*(?:sessionId|heartRate|activeCalories|miles|steps)/);
});

test('Watch outbound queued and interactive delivery outcomes are logged without workout identifiers or metrics',()=>{
 const source=readFileSync(new URL('../../watchos/SoulWalkWatchConnectivity.swift',import.meta.url),'utf8');
 assert.match(source,/tx application-context queued state=/);
 assert.match(source,/tx application-context failed state=.*domain=.*code=/);
 assert.match(source,/tx snapshot delivered replyAccepted=/);
 assert.match(source,/tx snapshot failed state=.*domain=.*code=/);
 assert.match(source,/queueTransitionSnapshot\(body, state: state, reason: "state-transition"\)/);
 assert.match(source,/queueTransitionSnapshot\(body, state: state, reason: "interactive-send-failed"\)/);
 assert.match(source,/didReceiveUserInfo[\s\S]*?self\.command\(userInfo\)/);
 assert.match(source,/guard !observingWorkout else \{ return \}/);
 assert.match(source,/snapshot deferred activation=.*companionInstalled=/);
 assert.doesNotMatch(source,/syncLogger\.(?:info|notice|error)\([^\n]*(?:sessionId|heartRate|activeCalories|miles|steps)/);
});

test('Active and Paused transitions use deduplicated queued fallback without issuing another HealthKit workout',()=>{
 const source=readFileSync(new URL('../../watchos/SoulWalkWatchConnectivity.swift',import.meta.url),'utf8');
 assert.match(source,/if state == "active" \|\| state == "paused"/);
 assert.match(source,/queuedTransitionKeys\.insert\(key\)\.inserted/);
 assert.match(source,/transferUserInfo\(\["snapshot": body\]\)/);
 assert.doesNotMatch(source.match(/private func queueTransitionSnapshot[\s\S]*?\n    }/)?.[0]??'',/HKWorkoutSession|startActivity|finishWorkout/);
});

test('invalid or incomplete workout snapshots are rejected',()=>{
 assert.equal(isValidWatchWorkoutSnapshot(snapshot({sessionId:'bad'})),false);
 assert.equal(isValidWatchWorkoutSnapshot(snapshot({seconds:Infinity})),false);
 assert.equal(isValidWatchWorkoutSnapshot(snapshot({heartRate:-1})),false);
 assert.equal(isValidWatchWorkoutSnapshot({...snapshot(),revision:0}),false);
});

test('completed Watch snapshots are not active and remain distinguishable from member history IDs',()=>{
 const completed=snapshot({state:'completed',status:'Saved to Apple Health'});
 assert.equal(isLiveWatchWorkout(completed),false);
 assert.notEqual('apple-health:'+completed.sessionId,'saved-member-walk');
});

test('iPhone start is acknowledged only for an idle Watch and duplicate active starts are idempotent',()=>{
 const id=snapshot().sessionId,command={action:'start',sessionId:id,sequence:1};
 assert.equal(decideWatchWorkoutCommand(command,null,0),'accept');
 assert.equal(decideWatchWorkoutCommand({...command,sequence:2},{sessionId:id,state:'starting'},1),'duplicate');
 assert.equal(decideWatchWorkoutCommand({...command,sequence:2},{sessionId:'b1234567-1234-4234-9234-123456789abc',state:'active'},1),'reject');
});

test('Watch-origin session state and live snapshots accept only matching ordered controls',()=>{
 const id=snapshot().sessionId,current={sessionId:id,state:'active'};
 assert.equal(decideWatchWorkoutCommand({action:'pause',sessionId:id,sequence:2},current,1),'accept');
 assert.equal(decideWatchWorkoutCommand({action:'finish',sessionId:id,sequence:1},current,1),'duplicate');
 assert.equal(decideWatchWorkoutCommand({action:'resume',sessionId:'b1234567-1234-4234-9234-123456789abc',sequence:3},current,1),'reject');
});

test('a completed session cannot be restarted with the same stable HealthKit sync ID',()=>{
 const id=snapshot().sessionId;
 assert.equal(decideWatchWorkoutCommand({action:'start',sessionId:id,sequence:2},{sessionId:id,state:'completed'},1),'reject');
 assert.equal(decideWatchWorkoutCommand({action:'start',sessionId:'b1234567-1234-4234-9234-123456789abc',sequence:2},{sessionId:id,state:'completed'},1),'accept');
});

test('Start → Pause → Resume → Finish requires Watch state acknowledgments and tolerates duplicate delivery',()=>{
 const id=snapshot().sessionId;
 let current={sessionId:id,state:'ready'},last=0;
 const issue=(action,sequence)=>decideWatchWorkoutCommand({action,sessionId:id,sequence},current,last);
 assert.equal(issue('start',1),'accept');current={sessionId:id,state:'active'};last=1;
 assert.equal(isWatchWorkoutCommandAcknowledged('start',current),true);
 assert.equal(issue('pause',2),'accept');
 assert.equal(isWatchWorkoutCommandAcknowledged('pause',{state:'pausing'}),false);
 current={sessionId:id,state:'paused'};last=2;
 assert.equal(isWatchWorkoutCommandAcknowledged('pause',current),true);
 assert.equal(issue('pause',2),'duplicate');
 assert.equal(isWatchWorkoutCommandAcknowledged('pause',current),true);
 assert.equal(issue('resume',3),'accept');current={sessionId:id,state:'active'};last=3;
 assert.equal(isWatchWorkoutCommandAcknowledged('resume',current),true);
 assert.equal(issue('pause',2),'duplicate');
 assert.equal(isWatchWorkoutCommandAcknowledged('pause',current),false);
 assert.equal(issue('finish',4),'accept');current={sessionId:id,state:'finishing'};last=4;
 assert.equal(isWatchWorkoutCommandAcknowledged('finish',current),true);
 assert.equal(issue('finish',4),'duplicate');
});
