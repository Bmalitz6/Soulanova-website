// Contract/type tests and an empty unavailable template only. No fictional course or provider data.
import {Buffer} from 'node:buffer';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';import ts from 'typescript';
const root=path.resolve('..'),base='soulgolf/satellite/contracts',hash=b=>createHash('sha256').update(b).digest('hex');
test('Session 5 imports preserve pinned source bytes with only the documented type-import adaptation',()=>{const m=JSON.parse(fs.readFileSync(base+'/SOURCE_MANIFEST.json','utf8'));assert.equal(m.status,'OFFLINE_REVIEW_ONLY_UNMOUNTED');assert.equal(m.liveCapabilityExtension,false);for(const f of m.files){let body=fs.readFileSync(path.join(root,f.localPath));assert.equal(hash(body),f.localSHA256);for(const a of f.adaptations){const s=body.toString();assert.equal(s.split(a.after).length,2);body=Buffer.from(s.replace(a.after,a.before));}assert.equal(hash(body),f.sourceSHA256);}});
test('unavailable template contains no course binding, source values, targets or live authority',()=>{const v=JSON.parse(fs.readFileSync(base+'/hole-supplement-candidate.unavailable.json','utf8'));assert.equal(v.status,'unavailable');assert.equal(v.use,'offline-review-only');assert.equal(v.scope,null);assert.equal(v.scorecard,null);assert.deepEqual(v.targets,[]);assert.equal(v.nativeAuthorization,null);assert.equal(v.liveActivationReady,false);assert.ok(Object.values(v.capabilities).every(x=>x===false));assert.equal(v.missingEvidence.length,8);});
test('compiler forbids live enablement, unreviewed course IDs, unsupported units, trace-derived targets and unconfirmed datum',()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'soulgolf-contract-')),file=path.join(dir,'check.ts'),module=path.resolve(base,'hole-supplement-candidate-v1');try{fs.writeFileSync(file,`import type {HoleSupplementCandidateV1,HoleSupplementNoLiveAuthorityV1,ReviewedSTRACKACourseId,DistanceUnit,HoleTargetCandidateV1} from ${JSON.stringify(module)};
declare const candidate:HoleSupplementCandidateV1;
const disabled:false=candidate.liveActivationReady;
const unauthenticated:null=candidate.nativeAuthorization;
const noGPS:false=candidate.capabilities.liveDistances;
// @ts-expect-error no JavaScript live override
const live:HoleSupplementNoLiveAuthorityV1={...candidate,liveActivationReady:true};
// @ts-expect-error no native authority from a JavaScript object
const forged:HoleSupplementNoLiveAuthorityV1={...candidate,nativeAuthorization:{}};
// @ts-expect-error only reviewed provider course IDs
const unknownCourse:ReviewedSTRACKACourseId='UNREVIEWED';
// @ts-expect-error unit must be explicitly supported
const unsupported:DistanceUnit='feet';
// @ts-expect-error traces cannot become point targets
const trace:HoleTargetCandidateV1['sourceGpsType']='GreenTrace';
// @ts-expect-error unconfirmed coordinates cannot become targets
const unconfirmed:HoleTargetCandidateV1['datum']='provider-geographic-unconfirmed';
`);const program=ts.createProgram([file],{noEmit:true,strict:true,skipLibCheck:true,types:[],target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,moduleResolution:ts.ModuleResolutionKind.Node10,ignoreDeprecations:'6.0'});const diagnostics=ts.getPreEmitDiagnostics(program);assert.deepEqual(diagnostics.map(d=>ts.flattenDiagnosticMessageText(d.messageText,' ')),[]);}finally{fs.rmSync(dir,{recursive:true});}});
test('review contract stays unmounted and member course recovery copy preserves one-time authorization semantics',()=>{
 const discovery=fs.readFileSync('soulgolf/canonical/src/data/teeTimes/discovery.ts','utf8');
 assert.doesNotMatch(discovery,/STRACKA|completeCourseReceive|gpsCourse/);
 assert.deepEqual(fs.readFileSync('soulgolf/canonical/src/data/teeTimes/bookingLinks.ts'),execFileSync('git',['show','c22ce0a:mobile-app/soulgolf/canonical/src/data/teeTimes/bookingLinks.ts']));
 const flow=fs.readFileSync('soulgolf/memberCourses/flow.ts','utf8');
 const preview=flow.slice(flow.indexOf('  async preview('),flow.indexOf('  async open('));
 const open=flow.slice(flow.indexOf('  async open('),flow.indexOf('  back()'));
 const background=flow.slice(flow.indexOf('  background()'),flow.indexOf('  invalidate()'));
 assert.match(preview,/if\(!reusable&&options\.geometry\.customerReceive\)/,'passive satellite browsing does not request course details unless authorized customer receive is configured');
 assert.match(preview,/ready\.ready&&ready\.ticket&&!used\.has\(ready\.ticket\)/,'preview dispatches only a current ready ticket and prevents reuse');
 assert.match(preview,/options\.geometry\.receive\(course,ready\.ticket\)/);
 assert.match(open,/if\(!readiness\.ready\|\|!readiness\.ticket\)/,'opening course details requires a valid authorization ticket');
 assert.match(open,/if\(used\.has\(readiness\.ticket\)\)/,'a consumed authorization ticket cannot be replayed');
 assert.match(open,/options\.geometry\.receive\(course,readiness\.ticket\)/);
 assert.match(flow,/function memberCourseRecoveryMessage/,'member-facing error normalization is isolated from authorization decisions');
 assert.match(background,/clearMap\('background'\)/,'background handling still clears volatile course maps with an explicit lifecycle reason');
 assert.match(fs.readFileSync('soulgolf/memberCourses/MemberCoursesScreen.tsx','utf8'),/CourseExperience/);
 assert.doesNotMatch(fs.readFileSync('soulgolf/SoulGolfHostScreen.tsx','utf8'),/HoleSupplementCandidate|hole-supplement-candidate/);
 for(const file of ['soulgolf/satellite/SatelliteCourseScreen.tsx','soulgolf/satellite/model.ts','soulgolf/memberCourses/flow.ts'])assert.doesNotMatch(fs.readFileSync(file,'utf8'),/HoleSupplementCandidate|hole-supplement-candidate/);
});
