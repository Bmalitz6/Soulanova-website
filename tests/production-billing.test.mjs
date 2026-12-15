import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import test from 'node:test';
import {createProductionBillingHandler} from '../supabase/functions/_shared/production-billing.mjs';
import runtime from '../supabase/functions/_shared/runtime.mjs';
import {productionOrigin} from '../supabase/functions/_shared/production-member-access.mjs';

const now = () => Date.UTC(2026, 11, 15);
const stripeSigningSecret = 'whsec_mockOnly';
const environment = {
  SUPABASE_URL: productionOrigin,
  MEMBERSHIP_SOULANOVA_MEMBERSHIP_MODE: 'live',
  MEMBERSHIP_SOULANOVA_CHECKOUT_ORIGIN: 'https://www.soulanova.com',
  MEMBERSHIP_STRIPE_SECRET_KEY: 'rk_live_MockOnly',
  MEMBERSHIP_SUPABASE_SECRET_KEY: 'sb_secret_mockOnly',
  MEMBERSHIP_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_mockOnly',
  MEMBERSHIP_STRIPE_WEBHOOK_SECRET: stripeSigningSecret,
  MEMBERSHIP_REVENUECAT_SECRET_API_KEY: 'mockOnly',
  MEMBERSHIP_REVENUECAT_WEBHOOK_HMAC_SECRET: 'mockOnlyNotARealSecretHere',
  MEMBERSHIP_REVENUECAT_STRIPE_S2S_CONFIGURED: 'true',
  MEMBERSHIP_STRIPE_AUTOMATIC_TAX_ENABLED: 'false'
};
const request = options => new Request(productionOrigin, options);
const noFetch = () => assert.fail('Provider or database was called');

test('Production routes require the platform project and live credentials and checkout requires activation', async () => {
  assert.equal((await createProductionBillingHandler('checkout', environment, {fetchImpl: noFetch})(request())).status, 503);
  for (const overrides of [
    {SUPABASE_URL: 'https://rhkaerduobytsmezllpe.supabase.co'},
    {MEMBERSHIP_STRIPE_SECRET_KEY: 'sk_test_MockOnly'},
    {MEMBERSHIP_SOULANOVA_MEMBERSHIP_MODE: 'sandbox'},
    {MEMBERSHIP_SOULANOVA_CHECKOUT_ORIGIN: 'https://soulanova-preview.vercel.app'}
  ]) {
    const handle = createProductionBillingHandler('stripe-webhook', {...environment, ...overrides}, {fetchImpl: noFetch});
    assert.equal((await handle(request())).status, 503);
  }
  const checkout = createProductionBillingHandler('checkout', {...environment, MEMBERSHIP_SOULANOVA_LIVE_CHECKOUT_ENABLED:'true'}, {fetchImpl: noFetch});
  assert.equal((await checkout(request({method:'POST'}))).status, 403);
  assert.equal((await checkout(request({method:'POST',headers:{origin:environment.MEMBERSHIP_SOULANOVA_CHECKOUT_ORIGIN}}))).status, 401);
});

test('Production verifies the Stripe signature and rejects Stripe sandbox events', async () => {
  const handle = createProductionBillingHandler('stripe-webhook', environment, {fetchImpl:noFetch,now});
  const send = (live, signed = true) => {
    const body = JSON.stringify({id:'evt_fixture', type:'checkout.session.expired', livemode:live});
    const timestamp = now() / 1000;
    const digest = createHmac('sha256', stripeSigningSecret).update(timestamp+'.'+body).digest('hex');
    return handle(request({method:'POST',body,headers:signed?{'stripe-signature':`t=${timestamp},v1=${digest}`}:{}}));
  };
  assert.equal((await send(true, false)).status, 400);
  assert.equal((await (await send(false)).json()).error.code, 'TEST_EVENT_FORBIDDEN');
  assert.deepEqual(await (await send(true)).json(), {received:true, ignored:true});
});

test('Production distinguishes live and sandbox prices and RevenueCat events', () => {
  const price={active:true,type:'recurring',currency:'usd',unit_amount:999,recurring:{interval:'month',interval_count:1},livemode:true};
  assert.equal(runtime.assertApprovedStripePrice(price,'soulanova_monthly',true),true);
  assert.equal(runtime.assertApprovedStripePrice(price,'soulanova_monthly'),false);
  assert.equal(runtime.assertApprovedStripePrice({...price,livemode:false},'soulanova_monthly',true),false);
  const productMap={'stripe:price_fixture':{enabled:true,entitlementKey:'soulanova_all_access',planKey:'soulanova_monthly'}};
  const event={
    id:'fixture', type:'INITIAL_PURCHASE', app_user_id:'38e745ac-c965-4f7a-8229-d245b83afc87',
    original_transaction_id:'sub_fixture', environment:'PRODUCTION', entitlement_ids:['soulanova_all_access'],
    store:'STRIPE', product_id:'price_fixture', expiration_at_ms:now()+1000, event_timestamp_ms:now()
  };
  assert.equal(runtime.normalizeRevenueCatEvent({event},productMap,now(),'PRODUCTION').accepted,true);
  assert.equal(runtime.normalizeRevenueCatEvent({event},productMap,now()).accepted,false);
  assert.equal(runtime.normalizeRevenueCatEvent({event:{...event,environment:'SANDBOX'}},productMap,now(),'PRODUCTION').accepted,false);
});
