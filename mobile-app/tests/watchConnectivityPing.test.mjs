import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Buffer} from 'node:buffer';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const load = (relative, nativeModules = {}) => {
  const source = read(relative);
  const js = ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const module = {exports:{}};
  const req = id => id === 'react-native'
    ? {AppState:{currentState:'active'},NativeModules:nativeModules,Platform:{OS:'ios'}}
    : id === './ownerFieldTest' ? {ownerFieldTestEnabled:true} : require(id);
  new Function('require','module','exports','__DEV__',js)(req,module,module.exports,false);
  return module.exports;
};

const life = {
  lastActivationCallbackAt:1700000000000,lastActivationCallbackState:'activated',lastActivationCallbackErrorCode:null,
  lastReachabilityCallbackAt:1700000000001,lastReachabilityCallbackReachable:true,lastPhonePingAt:1700000000002,lastPhonePingOutcome:'reply-verified'
};
const phone = {supported:true,activationState:'activated',activated:true,paired:true,appInstalled:true,reachable:true,
  delegateOwned:true,applicationState:'active',lifecycle:life};
const watch = {activationState:'activated',activated:true,companionAppInstalled:true,reachable:true,appForeground:'active',
  delegateOwned:true,lastActivationCallbackState:'activated',lastActivationCallbackErrorCode:null,lastActivationCallbackAt:1700000000000,
  lastReachabilityCallbackAt:1700000000001,lastReachabilityCallbackReachable:true,lastPingReceivedAt:1700000000002};

test('ping response sanitizer accepts only transport diagnostics and excludes unknown fields', () => {
  const {sanitizeWatchConnectivityPing} = load('mobile-app/soulgolf/watchConnectivityPingCore.ts');
  const result = sanitizeWatchConnectivityPing({ok:true,stage:'reply-verified',reason:'bidirectional-ping-passed',attempts:1,iphone:phone,watch});
  assert.equal(result?.ok,true);
  assert.equal(result?.watch?.appForeground,'active');
  assert.equal(sanitizeWatchConnectivityPing({ok:true,stage:'reply-verified',reason:'ok',attempts:1,iphone:phone,watch,accessToken:'secret'}),null);
  assert.equal(sanitizeWatchConnectivityPing({ok:true,stage:'reply-verified',reason:'ok',attempts:1,iphone:phone}),null);
});

test('Build 28 pong shape with omitted optional Watch diagnostics is accepted and normalized', () => {
  const {sanitizeWatchConnectivityPing} = load('mobile-app/soulgolf/watchConnectivityPingCore.ts');
  const build28Watch = {activationState:'activated',activated:true,companionAppInstalled:true,reachable:true,
    appForeground:'active',delegateOwned:true,lastActivationCallbackState:'activated',lastPingReceivedAt:1700000000002};
  const result = sanitizeWatchConnectivityPing({ok:true,stage:'reply-verified',reason:'bidirectional-ping-passed',attempts:1,iphone:phone,watch:build28Watch});
  assert.equal(result?.ok,true);
  assert.equal(result?.watch?.lastPingReceivedAt,1700000000002);
  assert.equal(result?.watch?.lastActivationCallbackAt,null);
  assert.equal(result?.watch?.lastActivationCallbackErrorCode,null);
  assert.equal(result?.watch?.lastReachabilityCallbackAt,null);
  assert.equal(result?.watch?.lastReachabilityCallbackReachable,null);
});

test('nonce mismatch remains a rejected application response', () => {
  const {sanitizeWatchConnectivityPing} = load('mobile-app/soulgolf/watchConnectivityPingCore.ts');
  const ios=read('mobile-app/ios/mobileapp/SoulWalkWatchConnectivityModule.swift');
  const ping=ios.slice(ios.indexOf('    func pingPairedWatch'),ios.indexOf('    @objc(sendGolfScorecardV2'));
  assert.match(ping,/let nonceMatches = reply\["nonce"\] as\? String == nonce/);
  const result=sanitizeWatchConnectivityPing({ok:false,stage:'reply-validation',reason:'watch-pong-nonce-mismatch',attempts:1,iphone:phone});
  assert.equal(result?.ok,false);
  assert.equal(result?.stage,'reply-validation');
  assert.equal(result?.reason,'watch-pong-nonce-mismatch');
});

test('ping results distinguish verified replies, application rejection, transport errors, and reply timeout', () => {
  const {sanitizeWatchConnectivityPing} = load('mobile-app/soulgolf/watchConnectivityPingCore.ts');
  const rejected = sanitizeWatchConnectivityPing({ok:false,stage:'reply-validation',reason:'watch-pong-nonce-mismatch',attempts:1,iphone:phone});
  assert.equal(rejected?.ok,false);
  assert.equal(rejected?.stage,'reply-validation');
  assert.equal(rejected?.reason,'watch-pong-nonce-mismatch');
  const transport = sanitizeWatchConnectivityPing({ok:false,stage:'send-message',reason:'watch-message-delivery-failed',attempts:1,iphone:phone,
    transportError:{domain:'WCErrorDomain',code:701,description:'The operation could not be completed (WCErrorDomain 701).'}});
  assert.equal(transport?.transportError?.domain,'WCErrorDomain');
  assert.equal(transport?.transportError?.code,701);
  assert.equal(sanitizeWatchConnectivityPing({ok:false,stage:'send-message',reason:'watch-message-delivery-failed',attempts:1,iphone:phone}),null);
  assert.equal(sanitizeWatchConnectivityPing({ok:false,stage:'send-timeout',reason:'watch-pong-timeout',attempts:1,iphone:phone})?.reason,'watch-pong-timeout');
  assert.equal(sanitizeWatchConnectivityPing({ok:false,stage:'send-message',reason:'watch-message-delivery-failed',attempts:1,iphone:phone,
    transportError:{domain:'WCErrorDomain',code:701,description:'https://host.invalid/token'}}),null);
  assert.equal(sanitizeWatchConnectivityPing({ok:false,stage:'send-message',reason:'watch-message-delivery-failed',attempts:1,iphone:phone,
    transportError:{domain:'WCErrorDomain\nsecret',code:701,description:'safe'}}),null);
});

test('owner diagnostics distinguish unavailable Watch callbacks from callbacks reported by the Watch', () => {
  const source = read('mobile-app/soulgolf/OwnerDeviceMetadataExport.tsx');
  assert.match(source, /ping\.watch\s*\n\s*\? <Text>Watch callbacks:/);
  assert.match(source, /Watch-side diagnostics unavailable: the Watch did not return a valid ping response, so its activation and reachability callbacks are unknown\./);
  assert.doesNotMatch(source, /ping\.watch\?\.lastActivationCallbackState\?\?\s*'none'/);
});

test('Watch foreground stale false reachability is retried until a signed proof is visible', async () => {
  const ready = {ready:true,watchInstallationScope:'watch-00000000-0000-4000-8000-000000000001',
    pairingBindingSHA256:'a'.repeat(64),watchPublicKeyX963Base64:Buffer.alloc(65,4).toString('base64'),
    watchPublicKeyX963SHA256:'b'.repeat(64),watchProofSHA256:'c'.repeat(64),
    watchProof:{algorithm:'ECDSA-SHA256',payloadBase64:Buffer.from('{}').toString('base64'),signatureBase64:Buffer.alloc(64,1).toString('base64')},
    proofVerifiedAt:1700000000000,receiverNativeIntegrationCommit:'d'.repeat(40),
    status:{supported:true,activationState:'activated',activated:true,paired:true,appInstalled:true,reachable:true},
    proofState:'signed-proof-fresh',proofMessageOutcome:'accepted'};
  const states = [
    {ready:false,reason:'watch-not-reachable',status:{activationState:'activated',paired:true,appInstalled:true,reachable:false},proofMessageOutcome:'not-received'},
    ready
  ];
  const bridge = {readScorecardV2Recipient:async()=>states.shift() ?? ready};
  const {waitForWatchProof} = load('mobile-app/soulgolf/watchPairingEnrollmentV1.ts',{SoulWalkWatchConnectivityModule:bridge});
  const result = await waitForWatchProof(100,1);
  assert.equal(result.ready,true);
  assert.equal(result.watchInstallationScope,ready.watchInstallationScope);
});

test('one coordinated WCSession owner installs its Watch message receiver before activation', () => {
  const ios = read('mobile-app/ios/mobileapp/SoulWalkWatchConnectivityModule.swift');
  const watchSource = read('watchos/SoulWalkWatchConnectivity.swift');
  const watchView = read('watchos/SoulWalkWatchView.swift');
  const mirror = read('mobile-app/ios/mobileapp/SoulWalkWorkoutMirror.swift');
  const activateBody = watchSource.slice(watchSource.indexOf('    func activate()'),watchSource.indexOf('    func updateAppForeground'));
  const pingBody = watchSource.slice(watchSource.indexOf('    private func receiveConnectivityPing'),watchSource.indexOf('    private func activationName'));
  assert.equal((ios.match(/final class .*WCSessionDelegate/g) ?? []).length,1);
  assert.equal((watchSource.match(/final class .*WCSessionDelegate/g) ?? []).length,1);
  assert.match(ios,/final class SoulWalkWatchConnectivityModule: RCTEventEmitter, WCSessionDelegate/);
  assert.doesNotMatch(mirror,/WCSessionDelegate/,'HealthKit mirrored workouts do not compete for WCSession.default.delegate');
  assert.ok(activateBody.indexOf('session.delegate = self') < activateBody.indexOf('session.activate()'));
  assert.match(watchSource,/session\(\_ session: WCSession, didReceiveMessage message: \[String : Any\], replyHandler:/);
  assert.match(pingBody,/soulgolf\.watchconnectivity\.ping\.v1/);
  assert.match(pingBody,/soulgolf\.watchconnectivity\.pong\.v1/);
  assert.match(pingBody,/"nonce": nonce/);
  assert.doesNotMatch(pingBody,/course|scorecard|token|credential/i);
  assert.match(watchSource,/func updateAppForeground\(_ active: Bool, source: String = "scene-phase"\)/);
  assert.match(watchSource,/sessionReachabilityDidChange\(_ session: WCSession\)/);
  const task = watchView.slice(watchView.indexOf('.task {'),watchView.indexOf('.onChange(of: workout.state)'));
  assert.ok(task.indexOf('.activate()') < task.indexOf('await workout.recoverIfNeeded()'), 'Watch registers the retained WCSession coordinator before recovery');
  assert.doesNotMatch(task,/updateAppForeground\(scenePhase/,'initial SwiftUI phase must not overwrite WatchKit lifecycle state');
  const phaseHandler = watchView.slice(watchView.indexOf('.onChange(of: scenePhase)'),watchView.indexOf('private var golfDashboard'));
  assert.match(phaseHandler,/phase == \.active[\s\S]*?source: "scene-phase-active"/);
  assert.match(phaseHandler,/phase == \.background[\s\S]*?source: "scene-phase-background"/);
  assert.doesNotMatch(phaseHandler,/phase == \.inactive/,'intermediate inactive phase must not cancel reachability retries');
  const appDelegate = watchView.slice(watchView.indexOf('final class SoulWalkApplicationDelegate'),watchView.indexOf('// BEGIN SOURCE-RENDERED WATCH PRESENTATION'));
  assert.match(appDelegate,/func applicationDidBecomeActive\(\)[\s\S]*?updateAppForeground\(true, source: "watchkit-did-become-active"\)/);
  assert.match(appDelegate,/func applicationWillResignActive\(\)[\s\S]*?updateAppForeground\(false, source: "watchkit-will-resign-active"\)/);
  assert.match(appDelegate,/func applicationDidEnterBackground\(\)[\s\S]*?updateAppForeground\(false, source: "watchkit-did-enter-background"\)/);
  assert.match(watchSource,/iPhone reachable/);
  assert.match(ios,/func pingPairedWatch[\s\S]*?timeout: TimeInterval = 8/);
});

test('ping sender preserves native delivery error and resolves reply, error, or timeout once', () => {
  const ios=read('mobile-app/ios/mobileapp/SoulWalkWatchConnectivityModule.swift');
  const ping=ios.slice(ios.indexOf('    func pingPairedWatch'),ios.indexOf('    @objc(sendGolfScorecardV2'));
  const watch=read('watchos/SoulWalkWatchConnectivity.swift');
  const receiver=watch.slice(watch.indexOf('    func session(_ session: WCSession, didReceiveMessage message: [String : Any], replyHandler:'),watch.indexOf('    func session(_ session: WCSession, didReceiveMessageData'));
  assert.match(ping,/errorHandler: \{ error in[\s\S]*?sanitizedPingTransportError\(error\)/);
  assert.match(ping,/"stage": "send-message"[\s\S]*?"transportError": safeError/);
  assert.match(ping,/"stage": "send-timeout"[\s\S]*?"reason": "watch-pong-timeout"/);
  assert.match(ping,/completionGate\.claim\(\)/);
  assert.match(receiver,/if message\["type"\] as\? String == "soulgolf\.watchconnectivity\.ping\.v1" \{\s*lastPingReceivedAt = Int64\(Date\(\)\.timeIntervalSince1970 \* 1000\)[\s\S]*?let reply = receiveConnectivityPing\(message, session: session\)[\s\S]*?lastPingReplySentAt = Int64\(Date\(\)\.timeIntervalSince1970 \* 1000\)[\s\S]*?replyHandler\(reply\)\s*return\s*\}/);
  assert.equal((receiver.match(/replyHandler\(reply\)/g)??[]).length,1);
  assert.match(watch,/private func receiveConnectivityPing[\s\S]*?return \["type": "soulgolf\.watchconnectivity\.pong\.v1"/);
});

test('Watch Connection and Source screen shows live callbacks in a scrollable owner-field panel', () => {
  const watch = read('watchos/SoulWalkWatchView.swift');
  const screen = watch.slice(watch.indexOf('.sheet(isPresented: $showingGolfDetails)'),watch.indexOf('private var walkingScreen'));
  assert.match(screen,/ScrollView\s*\{\s*VStack/);
  for (const label of ['WCSession activation','Watch app foreground','iPhone reachability','Last activation callback','Last ping received','Last ping reply','Last native error']) {
    assert.ok(screen.includes(label), `missing Watch diagnostic row: ${label}`);
  }
  assert.match(screen,/Last ping reply sent at[\s\S]*?lastPingReplySentAt|lastPingReplySentAt[\s\S]*?Last ping reply: no reply callback sent this session/);
  assert.match(screen,/#if DEBUG \|\| SOULGOLF_OWNER_FIELD_TEST[\s\S]*?WatchConnectivity diagnostics/);
  assert.match(watch,/private func diagnosticTime\(_ timestamp: Int64\?\)/);
  assert.doesNotMatch(screen,/lineLimit\(3\)/);
});

test('Watch ping diagnostics timestamp native receive and reply callbacks and retain native callback errors', () => {
  const watch = read('watchos/SoulWalkWatchConnectivity.swift');
  const route = watch.slice(watch.indexOf('    func session(_ session: WCSession, didReceiveMessage message: [String : Any], replyHandler:'),watch.indexOf('    func session(_ session: WCSession, didReceive file:'));
  const activation = watch.slice(watch.indexOf('    func session(_ session: WCSession, activationDidCompleteWith'),watch.indexOf('    func session(_ session: WCSession, didReceiveMessage message: [String : Any])'));
  assert.match(route,/lastPingReceivedAt = Int64\(Date\(\)\.timeIntervalSince1970 \* 1000\)/);
  assert.match(route,/lastPingReplySentAt = Int64\(Date\(\)\.timeIntervalSince1970 \* 1000\)/);
  assert.match(route,/lastPingReplyOutcome =/);
  assert.match(activation,/if let error \{ recordNativeError\(error, context: "WCSession activation callback"\) \}/);
  assert.match(watch,/func recordNativeError\(_ error: Error, context: String\)/);
  assert.match(watch,/lastNativeErrorDomain = String\(value\.domain\.prefix\(100\)\)/);
  assert.doesNotMatch(watch,/lastNativeError.*localizedDescription/);
});

test('Watch pong diagnostics omit nil fields instead of returning invalid NSNull property-list values', () => {
  const watch = read('watchos/SoulWalkWatchConnectivity.swift');
  const payload = watch.slice(watch.indexOf('    private func connectivityStatusPayload()'),watch.indexOf('    private func activationName'));
  assert.match(payload,/WCSession reply dictionaries are property lists/);
  assert.doesNotMatch(payload,/NSNull\s*\(/);
  const optionalFields = {
    lastActivationCallbackErrorCode:'lastActivationCallbackErrorCode',
    lastActivationCallbackAt:'lastActivationCallbackAt',
    lastReachabilityCallbackAt:'lastReachabilityCallbackAt',
    lastReachabilityCallbackValue:'lastReachabilityCallbackReachable',
    lastPingReceivedAt:'lastPingReceivedAt'
  };
  for (const [sourceField,payloadField] of Object.entries(optionalFields)) {
    assert.match(payload,new RegExp(`if let value = ${sourceField} \\{ payload\\["${payloadField}"\\] = value \\}`));
  }
  assert.match(payload,/return payload/);
});

test('pair enrollment waits for a transient unreachable snapshot and never calls issuer while waiting', () => {
  const pairing = read('mobile-app/soulgolf/watchPairingEnrollmentV1.ts');
  const waitBody = pairing.slice(pairing.indexOf('export async function waitForWatchProof'),pairing.indexOf('\n}\n\nexport async function createWatchPairEnrollment'));
  const enrollment = pairing.slice(pairing.indexOf('export async function enrollDevelopmentPairedWatch'));
  assert.match(waitBody,/bounded window/);
  assert.doesNotMatch(waitBody,/status\?\.reachable===false\)return/);
  assert.ok(enrollment.indexOf('await waitForWatchProof()') < enrollment.indexOf('const url=`${DEVELOPMENT_FUNCTIONS_ORIGIN}/soulgolf-watch-pairing`'));
});
