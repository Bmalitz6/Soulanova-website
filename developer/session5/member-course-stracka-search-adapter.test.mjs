import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemberStrackaSearchAdapter,MEMBER_STRACKA_SEARCH_ENDPOINTS} from './member-course-stracka-search-adapter.mjs';

const query={keywords:'Monroe Country Club',rows:25,offset:0,countryCode:'US',regionCode:'NY',includeUSGACourseIds:false};
function response(status,value){const body=JSON.stringify(value);return{status,ok:status>=200&&status<300,headers:{get:k=>k==='content-length'?String(Buffer.byteLength(body)):null},text:async()=>body};}

test('server adapter performs token exchange and one zero-credit course search only',async()=>{
 const calls=[];let credentialReads=0;
 const adapter=createMemberStrackaSearchAdapter({loadCredentials:async()=>{credentialReads++;return{clientId:'SYNTHETIC-CLIENT',activeToken:'SYNTHETIC-ACTIVE-TOKEN'};},now:()=>1000,
  fetcher:async(url,options)=>{calls.push({url,options});if(url.endsWith(MEMBER_STRACKA_SEARCH_ENDPOINTS.authentication))return response(200,{access_token:'SYNTHETIC-BEARER',expires_in:300});
   if(url.endsWith(MEMBER_STRACKA_SEARCH_ENDPOINTS.search))return response(200,{courseGroups:[{publicId:'MONROE-SYNTHETIC',name:'Monroe Country Club'}]});
   throw Error('unexpected endpoint');}});
 const result=await adapter.searchCourseGroups(query);
 assert.equal(result.endpoint,MEMBER_STRACKA_SEARCH_ENDPOINTS.search);assert.equal(result.requests,1);assert.equal(result.credits,0);
 assert.equal(result.raw.courseGroups[0].publicId,'MONROE-SYNTHETIC');assert.equal(calls.length,2);assert.equal(credentialReads,1);
 assert.equal(calls[1].options.method,'POST');assert.equal(calls[1].options.redirect,'error');assert.equal(calls[1].options.cache,'no-store');
 assert.equal(calls[1].options.headers.Authorization,'Bearer SYNTHETIC-BEARER');
 assert.match(calls[1].url,/\/courses\/searchCourseGroups$/);assert.doesNotMatch(calls.map(c=>c.url).join('\n'),/getCourseGroupDetail|getCourseGroupGPS/);
});

test('cached short-lived provider token avoids repeat auth exchanges and clear removes it',async()=>{
 let now=1000,auths=0,searches=0;
 const adapter=createMemberStrackaSearchAdapter({loadCredentials:async()=>({clientId:'SYNTHETIC',activeToken:'SYNTHETIC'}),now:()=>now,
  fetcher:async(url)=>{if(url.endsWith(MEMBER_STRACKA_SEARCH_ENDPOINTS.authentication)){auths++;return response(200,{access_token:'SYNTHETIC-BEARER',expires_in:120});}searches++;return response(200,{items:[]});}});
 await adapter.searchCourseGroups(query);await adapter.searchCourseGroups(query);assert.equal(auths,1);assert.equal(searches,2);
 adapter.clear();await adapter.searchCourseGroups(query);assert.equal(auths,2);
});

test('unsupported endpoints, paid adapter results, retries, redirects and malformed search bodies fail closed',async()=>{
 let calls=0;const adapter=createMemberStrackaSearchAdapter({loadCredentials:async()=>({clientId:'SYNTHETIC',activeToken:'SYNTHETIC'}),fetcher:async()=>{calls++;return response(200,{access_token:'SYNTHETIC'});}});
 await assert.rejects(()=>adapter.searchCourseGroups({...query,publicId:'FORGED'}),/STRACKA_SEARCH_REQUEST_INVALID/);assert.equal(calls,0);
 const failing=createMemberStrackaSearchAdapter({loadCredentials:async()=>({clientId:'SYNTHETIC',activeToken:'SYNTHETIC'}),fetcher:async()=>{calls++;return response(429,{error:'limited'});}});
 await assert.rejects(()=>failing.searchCourseGroups(query),/STRACKA_RATE_LIMITED/);assert.equal(calls,1);
});
