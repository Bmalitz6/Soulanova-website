import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemberCourseRouteMap,MEMBER_COURSE_PATHS,DEFAULT_MEMBER_COURSE_SERVICE} from './member-course-routes.mjs';

function response(){return{headersSent:false,writableEnded:false,writeHead(status,headers){this.status=status;this.headers=headers;this.headersSent=true;},end(body=''){this.body=String(body);this.writableEnded=true;}};}

test('authenticated V2 course path is mounted independently of legacy mTLS course-once',()=>{
 let calls=0;const handler=(_req,res)=>{calls++;res.writeHead(200,{'Cache-Control':'private, no-store'});res.end('ok');};
 const routes=createMemberCourseRouteMap({config:DEFAULT_MEMBER_COURSE_SERVICE,memberCourseOnceV2Handler:handler});
 const res=response();routes({method:'POST',url:MEMBER_COURSE_PATHS.memberCourseOnceV2},res);
 assert.equal(res.status,200);assert.equal(res.body,'ok');assert.equal(calls,1);
 const legacy=response();routes({method:'POST',url:MEMBER_COURSE_PATHS.courseOnce},legacy);assert.equal(legacy.status,503);
});

test('unprepared V2 route fails closed without provider dispatch or falling through to legacy route',()=>{
 const routes=createMemberCourseRouteMap({config:DEFAULT_MEMBER_COURSE_SERVICE});let calls=0;
 const res=response();routes({method:'POST',url:MEMBER_COURSE_PATHS.memberCourseOnceV2},res);
 assert.equal(res.status,503);assert.equal(JSON.parse(res.body).providerRequests,0);assert.equal(calls,0);
 const bad=response();routes({method:'GET',url:MEMBER_COURSE_PATHS.memberCourseOnceV2},bad);assert.equal(bad.status,405);
});
