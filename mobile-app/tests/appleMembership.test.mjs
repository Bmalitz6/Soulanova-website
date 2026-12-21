import test from 'node:test';
import assert from 'node:assert/strict';
import {APPLE_MEMBERSHIP_PRODUCTS, appleCustomerMatches, canShowFriendsWebsiteOffer, matchesApplePlan, parseAppleCheckout} from '../appleMembershipContract.ts';

const memberId='38e745ac-c965-4f7a-8229-d245b83afc87';
const otherId='6abcf615-b203-48f9-925a-9a89fd121234';
const monthly={planKey:'soulanova_monthly',productId:APPLE_MEMBERSHIP_PRODUCTS.soulanova_monthly};
const annual={planKey:'soulanova_annual',productId:APPLE_MEMBERSHIP_PRODUCTS.soulanova_annual};
const checkout={schemaVersion:1,memberId,active:false,friendsEligible:false,openCheckout:null,products:[annual,monthly]};

test('checkout binds exact enabled plan mappings to the confirmed member',()=>{
  assert.deepEqual(parseAppleCheckout(checkout,memberId)?.products,[monthly,annual]);
  assert.equal(parseAppleCheckout(checkout,otherId),null);
  assert.equal(parseAppleCheckout({...checkout,products:[monthly,{...annual,productId:'different_product'}]},memberId),null);
  assert.equal(parseAppleCheckout({...checkout,products:[monthly,monthly]},memberId),null);
  assert.equal(parseAppleCheckout({...checkout,openCheckout:'unexpected'},memberId),null);
  assert.equal(parseAppleCheckout({...checkout,active:true,products:[]},memberId)?.active,true);
  assert.equal(parseAppleCheckout({...checkout,openCheckout:'stripe',friendsEligible:true},memberId)?.openCheckout,'stripe');
});

test('displayed Apple products must match both product ID and recurring billing period',()=>{
  const base={identifier:monthly.productId,subscriptionPeriod:'P1M',productCategory:'SUBSCRIPTION',
    productType:'AUTO_RENEWABLE_SUBSCRIPTION',priceString:'$9.99',price:9.99};
  assert.equal(matchesApplePlan(monthly,base),true);
  assert.equal(matchesApplePlan(monthly,{...base,subscriptionPeriod:'P1Y'}),false);
  assert.equal(matchesApplePlan(monthly,{...base,priceString:''}),false);
  assert.equal(matchesApplePlan(monthly,{...base,productType:'NON_RENEWABLE_SUBSCRIPTION'}),false);
  assert.equal(matchesApplePlan(annual,{...base,identifier:annual.productId,subscriptionPeriod:'P1Y',priceString:'€99.99',price:99.99}),true);
});

test('RevenueCat identities cannot drift when restoring or switching members',()=>{
  assert.equal(appleCustomerMatches(memberId,memberId,memberId),true);
  assert.equal(appleCustomerMatches(memberId,otherId,memberId),false);
  assert.equal(appleCustomerMatches(memberId,memberId,otherId),false);
  assert.equal(appleCustomerMatches(memberId,'$RCAnonymousID:example',memberId),false);
});

test('the approved Friends website offer appears only on the U.S. Apple storefront',()=>{
  assert.equal(canShowFriendsWebsiteOffer(true,'USA'),true);
  assert.equal(canShowFriendsWebsiteOffer(false,'USA'),false);
  assert.equal(canShowFriendsWebsiteOffer(true,'CAN'),false);
  assert.equal(canShowFriendsWebsiteOffer(true,'AUT'),false);
  assert.equal(canShowFriendsWebsiteOffer(true,null),false);
});
