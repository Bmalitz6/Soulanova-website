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

test('Apple webhook has a dedicated signing secret and cannot process another provider', async () => {
  const appleSecret='fixtureAppleWebhookSigningSecret';
  const appId='app_apple_fixture';
  const env={...environment,MEMBERSHIP_REVENUECAT_APPLE_APP_ID:appId};
  const body=JSON.stringify({event:{id:'stripe-event',store:'STRIPE'}});
  const signedRequest=secret=>{
    const timestamp=now()/1000;
    const signature=createHmac('sha256',secret).update(`${timestamp}.${body}`).digest('hex');
    return request({method:'POST',body,headers:{'x-revenuecat-webhook-signature':`t=${timestamp},v1=${signature}`}});
  };
  assert.equal((await createProductionBillingHandler('apple-revenuecat-webhook',env,{fetchImpl:noFetch,now})(signedRequest(appleSecret))).status,503);
  const handle=createProductionBillingHandler('apple-revenuecat-webhook',{
    ...env,MEMBERSHIP_REVENUECAT_APPLE_WEBHOOK_HMAC_SECRET:appleSecret
  },{fetchImpl:noFetch,now});
  assert.equal((await handle(signedRequest(environment.MEMBERSHIP_REVENUECAT_WEBHOOK_HMAC_SECRET))).status,400);
  const ignored=await handle(signedRequest(appleSecret));
  assert.equal(ignored.status,200);
  assert.equal((await ignored.json()).reason,'provider_not_mapped_to_endpoint');
});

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

test('Checkout status discloses the verified member’s Friends offer without opening Stripe', async () => {
  const member = '38e745ac-c965-4f7a-8229-d245b83afc87';
  const headers = {origin:environment.MEMBERSHIP_SOULANOVA_CHECKOUT_ORIGIN,authorization:'Bearer sandbox-member-fixture'};
  const env = {...environment,MEMBERSHIP_SOULANOVA_LIVE_CHECKOUT_ENABLED:'true'};
  assert.equal((await createProductionBillingHandler('checkout',env,{fetchImpl:noFetch})(request({headers:{origin:headers.origin}}))).status,401);
  for (const approved of [false,true]) {
    const fetchImpl = async (url, options) => {
      assert.equal(url.origin,productionOrigin);
      if (url.pathname === '/auth/v1/user') {
        assert.equal(options.headers.authorization,headers.authorization);
        return Response.json({id:member,email_confirmed_at:new Date(now()).toISOString()});
      }
      assert.equal(url.searchParams.get('member_id'),'eq.'+member);
      if (url.pathname === '/rest/v1/membership_entitlements') return Response.json([]);
      if (url.pathname === '/rest/v1/membership_provider_customers') return Response.json([]);
      if (url.pathname === '/rest/v1/membership_friends_eligibility') {
        return Response.json(approved ? [{member_id:member,approved_at:new Date(now()).toISOString()}] : []);
      }
      assert.fail('Unexpected status request '+url.pathname);
    };
    const response = await createProductionBillingHandler('checkout',env,{fetchImpl,now})(request({headers}));
    assert.equal(response.status,200);
    const state = await response.json();
    assert.equal(state.active,false);
    assert.equal(state.canManageWebBilling,false);
    assert.equal(state.offer,approved?'friends_30':'standard');
    assert.deepEqual(state.plans.map(plan=>plan.amountCents),approved?[699,6930]:[999,9900]);
  }
});

test('An unapproved Friends checkout does not create a claim or Stripe customer', async () => {
  const calls = [];
  const store = {
    verifiedUser:async()=> '38e745ac-c965-4f7a-8229-d245b83afc87',
    findActiveEntitlement:async()=>null,
    isFriendsEligible:async()=>false,
    claimCheckout:async()=>calls.push('claim')
  };
  const stripe={request:async()=>calls.push('stripe')};
  const handle=runtime.createCheckoutHandler({
    config:{mode:'sandbox',stripeFriendsCouponId:'fixture_coupon'},store,stripe,now
  });
  const response=await handle(request({
    method:'POST',headers:{authorization:'Bearer sandbox-member-fixture'},
    body:JSON.stringify({planKey:'soulanova_monthly',offer:'friends_30',requestId:'friend-request-fixture'})
  }));
  assert.equal(response.status,403);
  assert.deepEqual(calls,[]);
});

test('Live checkout applies a validated live coupon only to the approved offer', async () => {
  const member = '38e745ac-c965-4f7a-8229-d245b83afc87';
  const config=runtime.readProductionConfig(
    {...Object.fromEntries(Object.entries(environment).filter(([key])=>key.startsWith('MEMBERSHIP_'))
      .map(([key,value])=>[key.slice('MEMBERSHIP_'.length),value])),
    SUPABASE_URL:productionOrigin, SOULANOVA_LIVE_CHECKOUT_ENABLED:'true'},
    'checkout'
  );
  assert.ok(config);
  const store={
    verifiedUser:async()=>member,
    findActiveEntitlement:async()=>null,
    isFriendsEligible:async id=>id===member,
    claimCheckout:async()=>'claimed',
    getStripeCustomer:async()=>'cus_fixture',
    getEnabledPlan:async()=>({plan_key:'soulanova_monthly'}),
    setCheckoutSession:async()=>{}
  };
  for (const friends of [false,true]) {
    const stripe={async request(method,path,payload) {
      if (path==='/customers/cus_fixture') return {id:'cus_fixture',metadata:{soulanova_auth_uuid:member}};
      if (path.startsWith('/prices/')) return {
        id:config.stripePriceIds.soulanova_monthly,active:true,type:'recurring',currency:'usd',unit_amount:999,
        recurring:{interval:'month',interval_count:1},product:'prod_fixture',livemode:true
      };
      if (path==='/subscriptions'||method==='GET'&&path==='/checkout/sessions') return {data:[]};
      if (path.startsWith('/coupons/')) {
        assert.ok(friends);
        return {id:config.stripeFriendsCouponId,livemode:true,valid:true,percent_off:30,duration:'forever'};
      }
      assert.equal(method,'POST');
      assert.equal(path,'/checkout/sessions');
      assert.equal(payload['discounts[0][coupon]'],friends?config.stripeFriendsCouponId:undefined);
      assert.equal(payload.success_url,config.appOrigin+'/app?membership=success#all-access');
      return {livemode:true,id:'cs_live_fixture',url:'https://checkout.stripe.com/c/pay/fixture',expires_at:now()/1000+1800};
    }};
    const handle=runtime.createCheckoutHandler({config,store,stripe,now});
    const response=await handle(request({
      method:'POST',headers:{authorization:'Bearer live-member-fixture'},
      body:JSON.stringify({planKey:'soulanova_monthly',requestId:'live-checkout-fixture',...(friends?{offer:'friends_30'}:{})})
    }));
    assert.equal(response.status,201);
  }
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

test('customer portal uses the signed-in member’s live Stripe customer and fresh session',async()=>{
  const member='38e745ac-c965-4f7a-8229-d245b83afc87';
  const store={verifiedUser:async()=>member,getStripeCustomer:async()=> 'cus_fixture'};
  const calls=[];
  const config=runtime.readProductionConfig({...Object.fromEntries(Object.entries(environment)
    .filter(([key])=>key.startsWith('MEMBERSHIP_')).map(([key,value])=>[key.slice('MEMBERSHIP_'.length),value])),
    SUPABASE_URL:productionOrigin},'portal');
  assert.ok(config);
  const stripe={verifyAccount:async()=>calls.push('account'),async request(method,path,body,key){
    calls.push(path);
    if(method==='GET')return {id:'cus_fixture',livemode:true,metadata:{soulanova_auth_uuid:member}};
    assert.equal(path,'/billing_portal/sessions');
    assert.equal(body.customer,'cus_fixture');
    assert.equal(body.configuration,config.stripePortalConfigurationId);
    assert.equal(body.return_url,'https://www.soulanova.com/app#all-access');
    assert.equal(key,undefined);
    return {livemode:true,url:'https://billing.stripe.com/p/session/fixture'};
  }};
  const handle=runtime.createCustomerPortalHandler({config,store,stripe});
  const response=await handle(request({method:'POST',headers:{authorization:'Bearer member-fixture'}}));
  assert.equal(response.status,200);
  assert.deepEqual(calls,['account','/customers/cus_fixture','/billing_portal/sessions']);
  const mismatch=runtime.createCustomerPortalHandler({config,store,stripe:{verifyAccount:async()=>{},request:async(method)=>{
    assert.equal(method,'GET');return {id:'cus_fixture',livemode:true,metadata:{soulanova_auth_uuid:'other-member'}};
  }}});
  assert.equal((await mismatch(request({method:'POST',headers:{authorization:'Bearer member-fixture'}}))).status,503);
});
