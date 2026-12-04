const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const file = path.join(__dirname, '../sms-compliance-site/membership-invitation/index.html');
const html = fs.readFileSync(file, 'utf8');

test('public invitation route supports secure email sign-in and registration', () => {
  assert.match(html, /\$\{ENDPOINT\}\/config/);
  assert.match(html, /auth\/v1\/otp/);
  assert.match(html, /create_user:true/);
  assert.match(html, /emailRedirectTo|redirect_to=/);
  assert.match(html, /invitationToken/);
});

test('acceptance sends the bearer token only to the Development acceptance endpoint', () => {
  assert.match(html, /https:\/\/rhkaerduobytsmezllpe\.supabase\.co\/functions\/v1\/membership-invitation-accept/);
  assert.match(html, /credentials:'omit'/);
  assert.match(html, /referrerPolicy:'no-referrer'/);
  assert.doesNotMatch(html, /service_role|service-role|secret_key/i);
  assert.doesNotMatch(html, /console\.(?:log|debug|info)\(/);
});

test('consent and entitlement are not inferred from loading the invitation page', () => {
  assert.match(html, /after you continue/);
  assert.match(html, /invitation was incomplete or invalid|invalid/);
  assert.doesNotMatch(html, /TWILIO_SMS_ENABLED|TWILIO_A2P_CAMPAIGN_APPROVED/);
});
