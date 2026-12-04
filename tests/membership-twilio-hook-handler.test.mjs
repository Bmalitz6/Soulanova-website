import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createMembershipInvitationTwilioHooks } from '../supabase/functions/_shared/membership-invitation-twilio-hooks.mjs';

const TOKEN = 'twilio-development-test-token';
const BASE = 'https://rhkaerduobytsmezllpe.supabase.co/functions/v1/membership-invitation-twilio-hooks';
const env = overrides => ({
  SUPABASE_URL: 'https://rhkaerduobytsmezllpe.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-key',
  TWILIO_AUTH_TOKEN: TOKEN,
  TWILIO_CALLBACK_BASE_URL: BASE,
  TWILIO_SMS_ENABLED: 'false',
  TWILIO_A2P_CAMPAIGN_APPROVED: 'false',
  ...overrides,
});
const sid = 'SM' + 'a'.repeat(32);
const phone = '+14155552671';

async function signature(url, params) {
  const pairs = [...params.entries()].sort(([ka, va], [kb, vb]) => ka === kb ? (va < vb ? -1 : va > vb ? 1 : 0) : (ka < kb ? -1 : ka > kb ? 1 : 0));
  const message = url + pairs.map(([key, value]) => `${key}${value}`).join('');
  const key = await webcrypto.subtle.importKey('raw', new TextEncoder().encode(TOKEN), { name:'HMAC', hash:'SHA-1' }, false, ['sign']);
  return Buffer.from(await webcrypto.subtle.sign('HMAC', key, new TextEncoder().encode(message))).toString('base64');
}

async function request(path, fields, settings = {}) {
  const form = new URLSearchParams(fields);
  const url = `${BASE}/${path}`;
  const headers = { 'content-type':'application/x-www-form-urlencoded' };
  headers['x-twilio-signature'] = settings.badSignature ? 'invalid' : await signature(url, form);
  return new Request(url, { method:'POST', headers, body:form.toString() });
}

function fixture({ settings = {}, rpcResults = {} } = {}) {
  const calls = [];
  const handler = createMembershipInvitationTwilioHooks({
    env: env(settings), cryptoImpl:webcrypto,
    fetchImpl:async (url, init) => {
      calls.push({ url:String(url), body:JSON.parse(init.body) });
      const name = String(url).split('/').at(-1);
      const result = rpcResults[name] ?? (name === 'record_membership_invitation_sms_status' ? 'updated' : 'updated');
      return new Response(JSON.stringify(result), { status:200, headers:{'content-type':'application/json'} });
    },
  });
  return { handler, calls };
}

const incoming = (body, extra = {}) => ({ To:'+18454976548', From:phone, Body:body, MessageSid:sid, ...extra });

test('VIP and FRIENDS keywords record one matching consent without granting a membership or sending before approval', async () => {
  for (const [keyword, expectedBenefit] of [['VIP','vip_six_months'],['FRIENDS','friends_30']]) {
    const f=fixture();
    const response=await f.handler(await request('inbound',incoming(keyword)));
    assert.equal(response.status,200);
    assert.match(await response.text(),/<Response\/>/);
    assert.equal(f.calls.length,1);
    assert.equal(f.calls[0].url.endsWith('/record_membership_invitation_sms_optin'),true);
    assert.equal(f.calls[0].body.p_benefit_key,expectedBenefit);
    assert.equal(f.calls[0].body.p_phone,phone);
  }
});

test('inbound handler validates Twilio signature and approved destination before any write', async () => {
  const bad=fixture();
  const badRequest=await request('inbound',incoming('VIP'),{badSignature:true});
  assert.equal((await bad.handler(badRequest)).status,403);
  assert.equal(bad.calls.length,0);
  const wrongTo=fixture();
  const wrongRequest=await request('inbound',incoming('VIP',{To:'+14155550000'}));
  assert.equal((await wrongTo.handler(wrongRequest)).status,403);
  assert.equal(wrongTo.calls.length,0);
});

test('Messaging Service identity must match when configured', async () => {
  const serviceSid='MG'+'b'.repeat(32);
  const match=fixture({settings:{TWILIO_MESSAGING_SERVICE_SID:serviceSid}});
  assert.equal((await match.handler(await request('inbound',incoming('FRIENDS',{MessagingServiceSid:serviceSid})))).status,200);
  const mismatch=fixture({settings:{TWILIO_MESSAGING_SERVICE_SID:serviceSid}});
  assert.equal((await mismatch.handler(await request('inbound',incoming('FRIENDS',{MessagingServiceSid:'MG'+'c'.repeat(32)})))).status,403);
  assert.equal(mismatch.calls.length,0);
});

test('STOP persists opt-out while disabled, duplicate callback cannot send a second confirmation', async () => {
  const f=fixture({rpcResults:{record_membership_invitation_sms_optout:'updated'}});
  const response=await f.handler(await request('inbound',incoming('STOP')));
  assert.equal(response.status,200);
  assert.equal(f.calls.length,1);
  assert.equal(f.calls[0].url.endsWith('/record_membership_invitation_sms_optout'),true);
  const duplicate=fixture({settings:{TWILIO_SMS_ENABLED:'true',TWILIO_A2P_CAMPAIGN_APPROVED:'true'},rpcResults:{record_membership_invitation_sms_optout:'duplicate'}});
  assert.match(await (await duplicate.handler(await request('inbound',incoming('STOP')))).text(),/<Response\/>/);
});

test('HELP reply requires both outbound enablement and carrier approval', async () => {
  for (const settings of [{TWILIO_SMS_ENABLED:'false',TWILIO_A2P_CAMPAIGN_APPROVED:'true'},{TWILIO_SMS_ENABLED:'true',TWILIO_A2P_CAMPAIGN_APPROVED:'false'}]) {
    const f=fixture({settings});
    const response=await f.handler(await request('inbound',incoming('HELP')));
    assert.equal(response.status,200);
    assert.match(await response.text(),/<Response\/>/);
    assert.equal(f.calls.length,0);
  }
  const ready=fixture({settings:{TWILIO_SMS_ENABLED:'true',TWILIO_A2P_CAMPAIGN_APPROVED:'true'}});
  assert.match(await (await ready.handler(await request('inbound',incoming('HELP')))).text(),/Reply STOP to opt out/);
  const advanced=fixture({settings:{TWILIO_SMS_ENABLED:'true',TWILIO_A2P_CAMPAIGN_APPROVED:'true'}});
  const advancedResponse=await advanced.handler(await request('inbound',incoming('HELP',{OptOutType:'HELP'})));
  assert.match(await advancedResponse.text(),/<Response\/>/);
});

test('Advanced Opt-Out STOP receives no duplicate reply; START clears no offer consent', async () => {
  const stop=fixture({settings:{TWILIO_SMS_ENABLED:'true',TWILIO_A2P_CAMPAIGN_APPROVED:'true'}});
  const stopResponse=await stop.handler(await request('inbound',incoming('STOP',{OptOutType:'STOP'})));
  assert.equal(stopResponse.status,200);
  assert.match(await stopResponse.text(),/<Response\/>/);
  assert.equal(stop.calls.length,1);
  assert.equal(stop.calls[0].url.endsWith('/record_membership_invitation_sms_optout'),true);

  const start=fixture({settings:{TWILIO_SMS_ENABLED:'true',TWILIO_A2P_CAMPAIGN_APPROVED:'true'}});
  assert.match(await (await start.handler(await request('inbound',incoming('START',{OptOutType:'START'})))).text(),/<Response\/>/);
  assert.equal(start.calls.length,0);
});

test('status callbacks are signature-checked and record sanitized status values', async () => {
  const f=fixture();
  const response=await f.handler(await request('status',{MessageSid:sid,MessageStatus:'delivered'}));
  assert.equal(response.status,204);
  assert.deepEqual(f.calls[0].body,{p_sid:sid,p_status:'delivered',p_error_code:null});
});
