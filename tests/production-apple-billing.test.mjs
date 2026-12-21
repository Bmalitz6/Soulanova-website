import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import runtime from '../supabase/functions/_shared/runtime.mjs';

const now=()=>Date.UTC(2026,11,21);
const member='38e745ac-c965-4f7a-8229-d245b83afc87';
const other='6abcf615-b203-48f9-925a-9a89fd121234';
const appId='app_apple_fixture';
const product='com.soulanova.wellness.allaccess.monthly';
const transaction='1000000000123456';
const renewal='1000000000123477';
const signingSecret='test-fixture-not-a-real-secret-123456';
const productMap={[`app_store:${product}`]:{enabled:true,entitlementKey:'soulanova_all_access',planKey:'soulanova_monthly'}};
const event={id:'apple-test',app_id:appId,type:'INITIAL_PURCHASE',store:'APP_STORE',environment:'PRODUCTION',
  app_user_id:member,original_app_user_id:member,aliases:[member],entitlement_ids:['soulanova_all_access'],
  product_id:product,original_transaction_id:transaction,transaction_id:transaction,
  expiration_at_ms:now()+30*86400000,event_timestamp_ms:now(),purchased_at_ms:now(),period_type:'NORMAL'};

function fixture(overrides={}) {
  const projected=[],completed=[],checked=[];
  const store={listEnabledProducts:async()=>productMap,claimRevenueCatEvent:async()=>true,
    applyEntitlement:async record=>{projected.push(record);return true;},
    completeAppleCheckout:async record=>completed.push(record.memberId),finishRevenueCatEvent:async()=>{},
    appleReviewExpiry:async id=>{checked.push(id);return overrides.reviewExpiry||null;}};
  const config={mode:'live',revenueCatAppleAppId:appId,revenueCatWebhookHmacSecret:signingSecret,
    appleReviewSandboxEnabled:overrides.sandbox===true};
  const handle=runtime.createRevenueCatWebhookHandler({config,store,now,getRevenueCatSubscriber:overrides.getRevenueCatSubscriber});
  const send=(changes={},signed=true)=>{
    const body=JSON.stringify({event:{...event,...changes}});
    const timestamp=now()/1000;
    const signature=createHmac('sha256',signingSecret).update(`${timestamp}.${body}`).digest('hex');
    return handle(new Request('https://fixture.invalid',{method:'POST',body,
      headers:{'x-revenuecat-webhook-signature':`t=${timestamp},v1=${signed?signature:'0'.repeat(64)}`}}));
  };
  return {projected,completed,checked,send};
}

test('the exact signed Apple subscription projects membership and completes an existing checkout',async()=>{
  const f=fixture();
  assert.equal((await f.send({},false)).status,400);
  assert.equal(f.projected.length,0);
  assert.equal((await f.send({app_id:'different_app'})).status,200);
  assert.equal(f.projected.length,0);
  assert.equal((await f.send({original_app_user_id:other})).status,409);
  assert.equal(f.projected.length,0);
  assert.equal((await f.send()).status,200);
  assert.equal(f.projected[0].memberId,member);
  assert.equal(f.projected[0].providerSubscriptionId,transaction);
  assert.equal(f.projected[0].underlyingStore,'app_store');
  assert.deepEqual(f.completed,[member]);
});

test('signed RevenueCat dashboard TEST events without transaction IDs grant no membership',async()=>{
  const f=fixture();
  const dashboardTest={type:'TEST',app_user_id:'dashboard-test-customer',original_app_user_id:'dashboard-test-customer',
    original_transaction_id:null,transaction_id:null};
  assert.equal((await f.send(dashboardTest,false)).status,400);
  const result=await f.send(dashboardTest);
  assert.equal(result.status,200);
  assert.equal((await result.json()).reason,'provider_test_event');
  assert.equal(f.projected.length,0);
  assert.equal(f.completed.length,0);
});

test('review sandbox receipts are isolated to explicitly enrolled accounts and bounded in time',async()=>{
  const disabled=fixture();
  await disabled.send({environment:'SANDBOX'});
  assert.equal(disabled.projected.length,0);
  const notEnrolled=fixture({sandbox:true});
  await notEnrolled.send({environment:'SANDBOX'});
  assert.equal(notEnrolled.projected.length,0);
  const expired=fixture({sandbox:true,reviewExpiry:new Date(now()-1).toISOString()});
  await expired.send({environment:'SANDBOX'});
  assert.equal(expired.projected.length,0);
  const reviewExpiry=new Date(now()+3600000).toISOString();
  const enrolled=fixture({sandbox:true,reviewExpiry});
  assert.equal((await enrolled.send({environment:'SANDBOX'})).status,200);
  assert.deepEqual(enrolled.checked,[member]);
  assert.equal(enrolled.projected[0].providerSubscriptionId,`apple-sandbox:${transaction}`);
  assert.equal(enrolled.projected[0].accessUntil,reviewExpiry);
});

test('Apple renewal refunds reconcile the current transaction against the original membership lineage',async()=>{
  const f=fixture({getRevenueCatSubscriber:async()=>({subscriber:{original_app_user_id:member,
    aliases:[member],subscriptions:{[product]:{store:'app_store',is_sandbox:false,store_transaction_id:renewal,
      expires_date:new Date(now()+1000).toISOString(),refunded_at:new Date(now()).toISOString()}},entitlements:{}}})});
  assert.equal((await f.send({type:'CANCELLATION',cancel_reason:'CUSTOMER_SUPPORT',transaction_id:renewal})).status,200);
  assert.equal(f.projected[0].status,'revoked');
  assert.equal(f.projected[0].providerSubscriptionId,transaction);
  assert.equal(f.completed.length,0);
});

test('website checkout waits for confirmed Apple purchases even during an entitlement callback delay',async()=>{
  const store={verifiedUser:async()=>member,findActiveEntitlement:async()=>null,
    claimCheckout:async()=>assert.fail('A second checkout would be unsafe')};
  const handle=runtime.createCheckoutHandler({config:{mode:'live',revenueCatAppleAppId:appId},store,stripe:{},now,
    getRevenueCatSubscriber:async()=>({subscriber:{original_app_user_id:member,aliases:[member],subscriptions:{
      [product]:{store:'app_store',is_sandbox:false,expires_date:new Date(now()+3600000).toISOString()}}}})});
  const reply=await handle(new Request('https://fixture.invalid',{method:'POST',headers:{authorization:'Bearer fixture-token'},
    body:JSON.stringify({planKey:'soulanova_monthly',requestId:'fixture-checkout-request'})}));
  assert.equal(reply.status,409);
  assert.equal((await reply.json()).error.code,'ALREADY_SUBSCRIBED');
});
