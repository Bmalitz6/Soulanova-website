import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const root = new URL('../', import.meta.url);
const read = path => fs.readFileSync(new URL(path, root), 'utf8');

test('SMS opt-in audit is serialized and a replay cannot restore consumed consent', () => {
  const sql = read('supabase/review/20261203_membership_twilio_invitations.sql');
  const start = sql.indexOf('create or replace function public.record_membership_invitation_sms_optin');
  const end = sql.indexOf('create or replace function public.create_membership_access_invitation_v2', start);
  const fn = sql.slice(start, end);
  assert.match(fn, /pg_advisory_xact_lock\(hashtextextended\('sms-optin:'\|\|p_phone,0\)\)/);
  assert.match(fn, /on conflict do nothing returning event_id into v_audit_id/);
  assert.match(fn, /if v_audit_id is null then return 'duplicate'/);
  assert.ok(fn.indexOf("if v_audit_id is null") < fn.indexOf('insert into public.membership_invitation_sms_consents'));
});

test('SMS invite and acceptance fail closed until campaign approval and require valid token/status', () => {
  const admin = read('supabase/functions/membership-invitation-admin/index.ts');
  const sql = read('supabase/review/20261203_membership_twilio_invitations.sql');
  assert.match(admin, /TWILIO_SMS_ENABLED.*!== "true" \|\| Deno\.env\.get\("TWILIO_A2P_CAMPAIGN_APPROVED"\) !== "true"/);
  assert.match(sql, /p_claim_token_sha256 is null or p_claim_token_sha256 !~/);
  assert.match(sql, /v\.delivery_channel in \('email','both'\) and v\.email_delivery_state<>'sent'/);
  assert.match(sql, /v\.delivery_channel in \('sms','both'\) and v\.sms_delivery_state not in \('queued','sent','delivered'\)/);
  assert.match(admin, /Msg & data rates may apply\. Reply STOP to opt out or HELP for help\./);
});

test('Twilio callbacks authenticate signatures, persist STOP and provide HELP after approval', () => {
  const hooks = read('supabase/functions/_shared/membership-invitation-twilio-hooks.mjs');
  assert.match(hooks, /x-twilio-signature/i);
  assert.match(hooks, /validSignature/);
  assert.match(hooks, /record_membership_invitation_sms_optout/);
  assert.match(hooks, /body === "HELP"/);
  assert.match(hooks, /Reply STOP to opt out/);
  assert.match(hooks, /TWILIO_SMS_ENABLED.*TWILIO_A2P_CAMPAIGN_APPROVED/);
  assert.match(hooks, /DEVELOPMENT_NUMBER/);
  assert.match(hooks, /record_membership_invitation_sms_optin/);
});

test('personalized email and SMS invitation links use the public claim route, separate from admin SSO', () => {
  const admin = read('supabase/functions/membership-invitation-admin/index.ts');
  assert.match(admin, /PUBLIC_INVITATION_BASE_URL/);
  assert.match(admin, /soulanova-sms-compliance\.vercel\.app/);
  assert.match(admin, /membership-invitation/);
  assert.match(admin, /const claimUrl = new URL\(PUBLIC_INVITATION_BASE_URL\)/);
  assert.match(admin, /new URL\(claimLink\)/);
  assert.doesNotMatch(admin, /new URL\("\/membership-development\/", allowedOrigin\)/);
});
