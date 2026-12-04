import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=path=>fs.readFileSync(new URL(path,import.meta.url),'utf8');
const between=(source,start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a+start.length);assert.ok(a>=0&&b>a);return source.slice(a,b);};

test('V2 iPhone sender reopens the encrypted cache and sends only through live paired WatchConnectivity',()=>{
 const native=read('../ios/mobileapp/SoulGolfTransientModule.swift');
 const sender=between(native,'@objc func memberCourseV2SendWatch','@objc func completeCourseRecordEvent');
 assert.match(sender,/memberCourseV2\.open\(member:member,publicId:publicId\)/);
 assert.match(sender,/memberCourseV2ProjectionMatchesSource\(hole,body:raw/);
 assert.match(sender,/watchDelivery.*paired-device-direct-volatile/);
 assert.match(sender,/watchPersistence.*false/);
 assert.match(sender,/serverPersistence.*false/);
 assert.match(sender,/sourceDataSHA256.*SHA256\.hash\(data:body\)/);
 for(const field of ['roundId','publicId','courseId','teeId','holeNumber','sequence','requestId','courseExpiresAt']) assert.ok(sender.includes(`"${field}"`),`sender packet must bind ${field}`);
 assert.match(sender,/SoulGolfReachableWatchTransport\.send\(payload,on:session\)/);
 assert.match(sender,/soulgolf\.member-course-watch-v2-challenge/);
 assert.doesNotMatch(sender,/transferUserInfo|updateApplicationContext|URLSession|enroll|profile/i);
});

test('Watch receiver verifies provider receipt signature, member/course identity and original expiry before volatile render',()=>{
 const watch=read('../../watchos/SoulWalkWatchConnectivity.swift');
 const receiver=between(watch,'private func receiveMemberCourseWatchV2','private func receiveDirectCacheWatchV3');
 for(const condition of ['session === WCSession.default','session.isCompanionAppInstalled','SecKeyVerifySignature','STRACKA_GI','ryan-powell-written-2026-11-25','paired-device-direct-volatile','watchPersistence"] as? Bool==false','serverPersistence"] as? Bool==false','noAITransfer"] as? Bool==true','signed["requestId"] as? String==requestId','message["challenge"] as? String==memberCourseV2Challenge','phoneCacheReopened"] as? Bool==true','now<expires','sequence==memberCourseV2Sequence','memberCourseV2Expiry=Task']) assert.ok(receiver.includes(condition),`missing ${condition}`);
 assert.match(watch,/soulgolf\.member-course-watch-v2-challenge/);
 assert.doesNotMatch(receiver,/UserDefaults|SoulGolfWatchVault|FileManager|transferUserInfo|updateApplicationContext/);
});

test('normal Resume uses authenticated local V2 cache transfer without profile renewal or a separate Watch grant',()=>{
 const host=read('../soulgolf/SoulGolfHostScreen.tsx');
 const resume=between(host,'const resumeWatchRoundDelivery=useCallback','const onPhoneRoundResumeRequested');
 assert.match(resume,/watchRoundRetry\.resume\(selected\.intent\)/);
 assert.doesNotMatch(resume,/renewEnrollmentProfile|enrollDevelopmentPairedWatch|prepareDirectCacheWatchV3/);
 assert.match(host,/prepareMemberCourseV2Watch/);
 assert.match(host,/memberCourseV2SendWatch/);
 assert.match(host,/watchRoundRetry\.setHandlers\(\{prepare:prepareMemberCourseV2Watch,deliver:deliverMemberCourseV2Watch\}\)/);
});

test('Watch clears provider course facts on expiry and app background while scoring uses the separate round journal',()=>{
 const watch=read('../../watchos/SoulWalkWatchConnectivity.swift');
 assert.match(watch,/clearMemberCourseV2\("Course authorization expired/);
 assert.match(watch,/clearMemberCourseV2\("Course details cleared while SoulGolf was closed/);
 const screen=read('../../watchos/SoulGolfVerifiedRoundScreen.swift');
 assert.match(screen,/SoulGolfRoundJournal/);
 assert.match(screen,/private func save\(_ score/);
});
