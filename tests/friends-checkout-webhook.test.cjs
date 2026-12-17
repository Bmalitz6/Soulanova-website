const assert = require('node:assert/strict');
const {createHash,createHmac} = require('node:crypto');
const test = require('node:test');

const memberId = '627153ee-16bf-4fe2-accd-dc4022f59f8f';
const now = Date.parse('2026-12-15T20:00:00Z');
const secret = 'whsec_test_fixture_never_used_outside_the_test';

async function runWebhook(handler, {
  offer = 'friends_30', subscriptionOffer = offer, discount = 300, invoiceTotal = 699, tax = 0,
  annual = false, ledger, legacy = false, pendingWebhooks = 3, simulateProviderFailure = false
} = {}) {
  const planKey = annual ? 'soulanova_annual' : 'soulanova_monthly';
  const metadata = {soulanova_auth_uuid: memberId, soulanova_plan_key: planKey};
  const subscriptionMetadata = {...metadata};
  if (offer) metadata.soulanova_offer = offer;
  if (subscriptionOffer) subscriptionMetadata.soulanova_offer = subscriptionOffer;
  const event = {
    id: 'evt_friends_fixture', livemode: false, pending_webhooks: pendingWebhooks, type: 'checkout.session.completed',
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
      subtotal_excluding_tax: annual ? 9900 : 999, total_excluding_tax: invoiceTotal - tax,
      total_discount_amounts: discount ? [{ amount: discount }] : []
    };
  }};
  const changes = [];
  const payload = JSON.stringify(event);
  if (ledger && legacy && !ledger.payload_sha256) {
    ledger.payload_sha256 = createHash('sha256').update(payload).digest('hex');
    ledger.status = 'retryable';
  }
  const store = {
    async claimStripeEvent(_id, hash) {
      if (!ledger) return true;
      if ((ledger.payload_sha256 && ledger.payload_sha256 !== hash)
        || (ledger.status && ledger.status !== 'retryable')) return false;
      ledger.payload_sha256 = hash;
      ledger.status = 'processing';
      return true;
    },
    async getStripeEventHash() { return ledger; },
    async getStripeOwner() { return memberId; },
    async getEnabledPlan() { return {plan_key: planKey}; },
    async markCheckoutComplete() { changes.push('checkout-complete'); },
    async finishStripeEvent(_id, status) {
      if (ledger) ledger.status = status;
      changes.push(status);
    }
  };
  const timestamp = Math.floor(now / 1000);
  const mac = createHmac('sha256', secret).update(timestamp + '.' + payload).digest('hex');
  const response = await handler({
    config: {stripeWebhookSecret: secret}, store, stripe, now: () => now,
    revenueCatRequest: async (path, options) => {
      assert.equal(path, '/receipts');
      assert.equal(options.body.app_user_id, memberId);
      if (simulateProviderFailure) throw Error('Temporary provider failure');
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
    for (const options of [{}, {invoiceTotal: 748, tax:49}, {offer:null, discount:0, invoiceTotal:999},
      {annual:true, discount:2970, invoiceTotal:6930}]) {
      assert.deepEqual(await runWebhook(handler, options), {
        status:200, changes:['purchase-forwarded','checkout-complete','processed']
      });
    }
    for (const options of [{discount:250, invoiceTotal:749}, {invoiceTotal:650}, {subscriptionOffer:null}]) {
      assert.deepEqual(await runWebhook(handler, options), {status:503, changes:['retryable']});
    }
  }
});

test('Stripe retries accept a changed delivery count and retain payment identity checks', async () => {
  const site = require('../lib/membership-launch-runtime.cjs');
  const edge = await import('../supabase/functions/_shared/runtime.mjs');
  for (const runtime of [site, edge.default]) {
    const handler = runtime.createStripeCheckoutWebhookHandler;
    const ledger = {};
    const annualCheckout = {ledger, annual:true, discount:2970, invoiceTotal:6930};
    assert.deepEqual(await runWebhook(handler, {...annualCheckout, simulateProviderFailure:true}), {
      status:503, changes:['retryable']
    });
    assert.deepEqual(await runWebhook(handler, {...annualCheckout, pendingWebhooks:1, discount:2000}), {
      status:400, changes:[]
    });
    assert.deepEqual(await runWebhook(handler, {...annualCheckout, pendingWebhooks:1}), {
      status:200, changes:['purchase-forwarded','checkout-complete','processed']
    });
    assert.deepEqual(await runWebhook(handler, {...annualCheckout, pendingWebhooks:0}), {status:200, changes:[]});
    assert.deepEqual(await runWebhook(handler, {ledger:{}, legacy:true}), {
      status:200, changes:['purchase-forwarded','checkout-complete','processed']
    });
  }
});

test('RevenueCat product resolution accepts a verified discounted Stripe invoice', async () => {
  const site = require('../lib/membership-launch-runtime.cjs');
  const edge = await import('../supabase/functions/_shared/runtime.mjs');
  const price = {
    id:'price_friday_fixture', active:true, type:'recurring', currency:'usd', unit_amount:999,
    recurring:{interval:'month',interval_count:1}, livemode:false, product:'prod_FridayFixture'
  };
  const stripeSubscription = {
    id:'sub_FridayFixture', customer:'cus_FridayFixture', livemode:false, status:'active', latest_invoice:'in_FridayFixture',
    metadata:{soulanova_auth_uuid:memberId,soulanova_plan_key:'soulanova_monthly',soulanova_offer:'friends_30'},
    items:{data:[{quantity:1,price}]}
  };
  const store = {
    getStripeOwner:async () => memberId,
    getEnabledPlan:async () => ({plan_key:'soulanova_monthly'})
  };
  const event = {
    environment:'SANDBOX', store:'STRIPE', app_user_id:memberId, product_id:price.product,
    original_transaction_id:stripeSubscription.id, type:'INITIAL_PURCHASE'
  };
  for (const runtime of [site, edge.default]) {
    function resolver(total) {
      const stripe = {
        async verifyAccount() {},
        async request(_method,path) {
          if(path.startsWith('/subscriptions/'))return stripeSubscription;
          if(path.startsWith('/prices/'))return price;
          assert.equal(path,'/invoices/in_FridayFixture');
          return {
            customer:stripeSubscription.customer, livemode:false, status:'paid', currency:'usd',
            subtotal_excluding_tax:999, total, amount_paid:total, total_excluding_tax:total,
            total_discount_amounts:[{amount:300}]
          };
        }
      };
      return runtime.createStripeRevenueCatProductResolver({
        config:{supabaseOrigin:'https://ugznzecwljhfblnxeorw.supabase.co',sandboxTarget:'v1-rehearsal',stripePriceIds:{soulanova_monthly:price.id}},
        store,stripe
      });
    }
    assert.equal((await resolver(699)(event)).planKey,'soulanova_monthly');
    await assert.rejects(() => resolver(689)(event), /stripe_product_resolution_invoice_not_paid/);
  }
});


test('The protected rehearsal checkout receives the configured sandbox Friends coupon', () => {
  const stagingOrigin = require('../lib/membership-staging-origin.cjs');
  const preview = {
    VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'codex/v1-release-rehearsal',
    VERCEL_URL:'soulanova-fixture.vercel.app',STRIPE_FRIENDS_COUPON_ID:'sandboxFriends',
  };
  assert.equal(stagingOrigin(preview).STRIPE_FRIENDS_COUPON_ID,'sandboxFriends');
  assert.equal(stagingOrigin({...preview,STAGING_MEMBERSHIP_STRIPE_FRIENDS_COUPON_ID:'rehearsalFriends'}).STRIPE_FRIENDS_COUPON_ID,'rehearsalFriends');
  const production={...preview,VERCEL_ENV:'production'};
  assert.equal(stagingOrigin(production),production);
});
