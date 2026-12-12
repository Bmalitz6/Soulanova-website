'use strict';
// Policy for an approved member and server-selected Stripe price and coupon.
const PROGRAMS=Object.freeze({friends_30:Object.freeze({percent:30,duration:'forever',cap:100})});
const MONTHLY='price_1UbqNpFCUvUKGbhsxyRl4tCk';
const ANNUAL='price_1UbqNsFCUvUKGbhsqrjMJq58';
function couponId(promo){const value=promo?.promotion?.coupon??promo?.coupon;return typeof value==='string'?value:value?.id;}
function summarize(promo,coupon){return{promotionCodeId:promo.id,code:promo.code,active:promo.active,livemode:promo.livemode,promotionMaxRedemptions:promo.max_redemptions??null,promotionTimesRedeemed:promo.times_redeemed,expiresAt:promo.expires_at??null,couponId:coupon.id,couponValid:coupon.valid,couponPercentOff:coupon.percent_off,couponAmountOff:coupon.amount_off??null,couponDuration:coupon.duration,couponMonths:coupon.duration_in_months??null,couponMaxRedemptions:coupon.max_redemptions??null,couponTimesRedeemed:coupon.times_redeemed,eligibleProductIds:coupon.applies_to?.products??null};}
function validateFriendsCoupon({coupon,productId,livemode=false,now=Math.floor(Date.now()/1000)}){
 const appliesTo=coupon?.applies_to;
 const productScopeValid=appliesTo==null||(Array.isArray(appliesTo.products)&&appliesTo.products.includes(productId));
 if(typeof livemode!=='boolean'||!coupon||coupon.livemode!==livemode||coupon.valid!==true||coupon.percent_off!==30||coupon.amount_off!=null||coupon.duration!=='forever'||coupon.duration_in_months!=null||!productId||!productScopeValid)throw Error('friends_coupon_not_eligible');
 if(coupon.redeem_by!=null&&(!Number.isSafeInteger(coupon.redeem_by)||coupon.redeem_by<=now))throw Error('friends_coupon_expired');
 // A fixed server-selected coupon and allow_promotion_codes=false are
 // mutually rejected by Stripe Checkout. Omitting the field keeps promotion
 // code entry disabled while the pre-applied discount remains server-bound.
 return Object.freeze({'discounts[0][coupon]':coupon.id});
}
function validateFriendsCheckout({planKey,priceId,priceIds,couponId:configuredCouponId,coupon,productId,eligible,livemode=false}){
 if(!eligible)throw Error('friends_not_eligible');
 if(!configuredCouponId||coupon?.id!==configuredCouponId)throw Error('friends_coupon_not_configured');
 const testPriceIds={soulanova_monthly:MONTHLY,soulanova_annual:ANNUAL};
 const approvedPrices=priceIds??(livemode===false?testPriceIds:null);
 if(!Object.hasOwn(testPriceIds,planKey)||typeof priceId!=='string'||!priceId||approvedPrices?.[planKey]!==priceId)throw Error('invalid_plan');
 return validateFriendsCoupon({coupon,productId,livemode});
}
function evaluateVipGrant({memberId,invitation,now=Date.now()}){
 if(typeof memberId!=='string'||!invitation||invitation.memberId!==memberId||invitation.state!=='accepted'||invitation.revokedAt||!Number.isFinite(Date.parse(invitation.acceptedAt))||!Number.isFinite(Date.parse(invitation.expiresAt)))return null;
 const start=Date.parse(invitation.acceptedAt),end=Date.parse(invitation.expiresAt);if(end<=now||end<=start||end!==Date.parse(vipExpiryFromAcceptance(invitation.acceptedAt)))return null;
 return Object.freeze({memberId,entitlementKey:'soulanova_all_access',source:'soulanova_vip',status:'active',accessUntil:new Date(end).toISOString(),verified:true});
}
function vipExpiryFromAcceptance(acceptedAt){const start=new Date(acceptedAt);if(!Number.isFinite(start.getTime()))throw Error('invalid_acceptance_time');const monthIndex=start.getUTCMonth()+6;const year=start.getUTCFullYear()+Math.floor(monthIndex/12);const month=monthIndex%12;const day=Math.min(start.getUTCDate(),new Date(Date.UTC(year,month+1,0)).getUTCDate());const end=new Date(start);end.setUTCFullYear(year,month,day);return end.toISOString();}
module.exports=Object.freeze({PROGRAMS,MONTHLY,ANNUAL,couponId,summarize,validateFriendsCoupon,validateFriendsCheckout,evaluateVipGrant,vipExpiryFromAcceptance});
