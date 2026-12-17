'use strict';

const STAGING_BRANCH = 'codex/v1-release-rehearsal';

module.exports = env => {
  if (env.VERCEL_ENV !== 'preview' || env.VERCEL_GIT_COMMIT_REF !== STAGING_BRANCH
      || !/^[a-z0-9-]+\.vercel\.app$/.test(env.VERCEL_URL || '')) {
    return env;
  }
  return {
    VERCEL_ENV: 'preview',
    SOULANOVA_SANDBOX_TARGET: 'v1-rehearsal',
    SOULANOVA_MEMBERSHIP_MODE: 'sandbox',
    SOULANOVA_TEST_CHECKOUT_ENABLED: 'true',
    SOULANOVA_CHECKOUT_ORIGIN: 'https://' + env.VERCEL_URL,
    SUPABASE_URL: 'https://ugznzecwljhfblnxeorw.supabase.co',
    SUPABASE_SECRET_KEY: env.STAGING_MEMBERSHIP_SUPABASE_SECRET_KEY,
    SUPABASE_PUBLISHABLE_KEY: env.STAGING_MEMBERSHIP_SUPABASE_PUBLISHABLE_KEY,
    STRIPE_SECRET_KEY: env.STAGING_MEMBERSHIP_STRIPE_SECRET_KEY,
    STRIPE_FRIENDS_COUPON_ID: env.STAGING_MEMBERSHIP_STRIPE_FRIENDS_COUPON_ID || env.STRIPE_FRIENDS_COUPON_ID,
    STRIPE_MONTHLY_PRICE_ID: 'price_1UbqNpFCUvUKGbhsxyRl4tCk',
    STRIPE_ANNUAL_PRICE_ID: 'price_1UbqNsFCUvUKGbhsqrjMJq58'
  };
};
