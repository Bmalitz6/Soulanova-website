import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createMembershipInvitationAcceptHandler } from '../supabase/functions/_shared/membership-invitation-accept.mjs';

const ORIGIN='https://soulanova-sms-compliance.vercel.app';
const DEV='https://rhkaerduobytsmezllpe.supabase.co';
const MEMBER='9a1f0ce7-2c8b-4ee6-a9f5-e81026f7d231';
const TOKEN='a'.repeat(43);
const env={SUPABASE_URL:DEV,SUPABASE_ANON_KEY:'publishable-test-key',SUPABASE_SERVICE_ROLE_KEY:'service-test-key',SOULANOVA_INVITATION_ACCEPT_ORIGIN:ORIGIN};
const headers={'origin':ORIGIN};

function fixture({rpcResult={result:'accepted',benefit_key:'vip_six_months'},user={id:MEMBER,email_confirmed_at:'2026-12-03T00:00:00Z',is_anonymous:false},settings={}}={}){
  const calls=[];
  const handler=createMembershipInvitationAcceptHandler({env:{...env,...settings},cryptoImpl:webcrypto,fetchImpl:async(url,init={})=>{
    calls.push({url:String(url),headers:init.headers,body:init.body?JSON.parse(init.body):null});
    if(String(url).endsWith('/auth/v1/user'))return new Response(JSON.stringify(user),{status:user?200:401});
    if(String(url).endsWith('/rpc/accept_membership_access_invitation_v2'))return new Response(JSON.stringify(rpcResult),{status:200});
    throw new Error('unexpected call');
  }});
  return {handler,calls};
}

test('public publishable configuration is origin-limited and contains no server key',async()=>{
  const f=fixture();
  const r=await f.handler(new Request(`${DEV}/functions/v1/membership-invitation-accept/config`,{headers}));
  assert.equal(r.status,200);
  const body=await r.json();
  assert.deepEqual(Object.keys(body).sort(),['schemaVersion','supabasePublishableKey','supabaseUrl'].sort());
  assert.equal(body.supabaseUrl,DEV);
  assert.equal(body.supabasePublishableKey,'publishable-test-key');
  assert.equal(JSON.stringify(body).includes('service-test-key'),false);
  const denied=await f.handler(new Request(`${DEV}/functions/v1/membership-invitation-accept/config`,{headers:{origin:'https://evil.example'}}));
  assert.equal(denied.status,403);
});

test('acceptance requires an authenticated verified member and one valid token field',async()=>{
  const f=fixture();
  const unauth=await f.handler(new Request(`${DEV}/functions/v1/membership-invitation-accept/accept`,{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({invitationToken:TOKEN})}));
  assert.equal(unauth.status,401);
  const bad=await f.handler(new Request(`${DEV}/functions/v1/membership-invitation-accept/accept`,{method:'POST',headers:{...headers,'content-type':'application/json',authorization:'Bearer fake-token'},body:JSON.stringify({invitationToken:'short'})}));
  assert.equal(bad.status,400);
  assert.equal(f.calls.length,0);
});

test('acceptance derives member from Auth, hashes the token, and returns only the approved benefit',async()=>{
  const f=fixture();
  const response=await f.handler(new Request(`${DEV}/functions/v1/membership-invitation-accept/accept`,{method:'POST',headers:{...headers,'content-type':'application/json',authorization:'Bearer user-access-token'},body:JSON.stringify({invitationToken:TOKEN})}));
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{schemaVersion:1,result:'accepted',benefit:'vip_six_months'});
  assert.equal(f.calls.length,2);
  assert.equal(f.calls[0].url,`${DEV}/auth/v1/user`);
  assert.deepEqual(f.calls[1].body,{p_member_id:MEMBER,p_token_sha256:await (async()=>[...new Uint8Array(await webcrypto.subtle.digest('SHA-256',new TextEncoder().encode(TOKEN)))].map(v=>v.toString(16).padStart(2,'0')).join(''))()});
  assert.equal(JSON.stringify(f.calls).includes(TOKEN),false);
});

test('expired, revoked and invalid invitations map to safe responses',async()=>{
  for(const [rpcResult,status,code] of [[{result:'expired'},410,'INVITATION_EXPIRED'],[{result:'revoked'},410,'INVITATION_EXPIRED'],[{result:'invalid'},404,'INVITATION_NOT_AVAILABLE']]){
    const f=fixture({rpcResult});
    const r=await f.handler(new Request(`${DEV}/functions/v1/membership-invitation-accept/accept`,{method:'POST',headers:{...headers,'content-type':'application/json',authorization:'Bearer access-token'},body:JSON.stringify({invitationToken:TOKEN})}));
    assert.equal(r.status,status);assert.deepEqual(await r.json(),{error:code});
  }
});

test('configuration mismatch fails closed before returning browser configuration',async()=>{
  const f=fixture({settings:{SUPABASE_URL:'https://wrong-project.supabase.co'}});
  const r=await f.handler(new Request(`${DEV}/functions/v1/membership-invitation-accept/config`,{headers}));
  assert.equal(r.status,503);
  assert.deepEqual(await r.json(),{error:'INVITATION_UNAVAILABLE'});
});
