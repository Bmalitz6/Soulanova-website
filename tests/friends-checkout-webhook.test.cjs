const assert = require('node:assert/strict');
const {createHmac} = require('node:crypto');
const test = require('node:test');

const memberId = '627153ee-16bf-4fe2-accd-dc4022f59f8f';
const now = Date.parse('2026-12-15T20:00:00Z');
const secret = 'whsec_test_fixture_never_used_outside_the_test';

async function runWebhook(handler, {offer = 'friends_30', subscriptionOffer = offer, discount = 300, invoiceTotal = 699, tax = 0} = {}) {
  const metadata = {soulanova_auth_uuid: memberId, soulanova_plan_key: 'soulanova_monthly'};
  const subscriptionMetadata = {...metadata};
  if (offer) metadata.soulanova_offer = offer;
  if (subscriptionOffer) subscriptionMetadata.soulanova_offer = subscriptionOffer;
  const event = {
    id: 'evt_friends_fixture', livemode: false, type: 'checkout.session.completed',
    data: {object: {
      id: 'cs_test_friends_fixture', mode: 'subscription', payment_status: 'paid',
      subscription: 'sub_friends_fixture', customer: 'cus_friends_fixture',
      client_reference_id: memberId, metadata, total_details: {amount_discount: discount}
    }}
  };
  const stripe = {async request(method, path) {
    assert.equal(method, 'GET');
    if (path === '/subscriptions/sub_friends_fixture') return {
      customer: 'cus_friends_fixture', status: 'active', latest_invoice: 'in_friends_fixture',
      metadata: subscriptionMetadata, items: { data: [{ price: {id: 'price_monthly_fixture', livemode: false} }] }
    };
    assert.equal(path, '/invoices/in_friends_fixture');
    return {
      status: 'paid', currency: 'usd', amount_paid: invoiceTotal, total: invoiceTotal,
      subtotal_excluding_tax: 999, total_excluding_tax: invoiceTotal - tax,
      total_discount_amounts: discount ? [{ amount: discount }] : []
    };
  }};
  const changes = [];
  const store = {
    async claimStripeEvent() { return true; },
    async getStripeOwner() { return memberId; },
    async getEnabledPlan() { return {plan_key: 'soulanova_monthly'}; },
    async markCheckoutComplete() { changes.push('checkout-complete'); },
    async finishStripeEvent(_id, status) { changes.push(status); }
  };
  const payload = JSON.stringify(event);
  const timestamp = Math.floor(now / 1000);
  const mac = createHmac('sha256', secret).update(timestamp + '.' + payload).digest('hex');
  const response = await handler({
    config: {stripeWebhookSecret: secret}, store, stripe, now: () => now,
    revenueCatRequest: async (path, options) => {
      assert.equal(path, '/receipts');
      assert.equal(options.body.app_user_id, memberId);
      changes.push('purchase-forwarded');
    }
  })(new Request('https://membership.test/stripe-webhook', {
    method: 'POST', body: payload, headers: {'stripe-signature': 't=' + timestamp + ',v1=' + mac}
  }));
  return {status: response.status, changes};
}

test('both Stripe handlers recognize exact Friends payments and preserve ordinary checkout', async () => {
  const site = require('../lib/membership-launch-runtime.cjs');
  const edge = await import('../supabase/functions/_shared/runtime.mjs');
  for (const runtime of [site, edge.default]) {
    const handler = runtime.createStripeCheckoutWebhookHandler;
    for (const options of [{}, {invoiceTotal: 748, tax:49}, {offer:null, discount:0, invoiceTotal:999}]) {
      assert.deepEqual(await runWebhook(handler, options), {
        status:200, changes:['purchase-forwarded','checkout-complete','processed']
      });
    }
    for (const options of [{discount:250, invoiceTotal:749}, {invoiceTotal:650}, {subscriptionOffer:null}]) {
      assert.deepEqual(await runWebhook(handler, options), {status:503, changes:['retryable']});
    }
  }
});
