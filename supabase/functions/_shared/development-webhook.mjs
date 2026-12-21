import runtime from './runtime.mjs';
// Explicit prefixed secrets prevent accidental use of platform-provided legacy keys.
export function createDevelopmentWebhook(purpose, environment, {fetchImpl = globalThis.fetch, now} = {}) {
  if (!['stripe-webhook', 'revenuecat-webhook', 'apple-revenuecat-webhook'].includes(purpose)) throw Error('Unsupported webhook');
  const env = Object.fromEntries(Object.entries(environment).filter(([key]) => key.startsWith('MEMBERSHIP_')).map(([key, value]) => [key.slice(11), value]));
  env.VERCEL_ENV = 'development';
  // The platform URL identifies the actual project running this handler.
  // The runtime validates that it matches the explicitly selected sandbox target.
  env.SUPABASE_URL = environment.SUPABASE_URL;
  const appleOnly = purpose === 'apple-revenuecat-webhook';
  if (appleOnly) env.REVENUECAT_WEBHOOK_HMAC_SECRET = env.REVENUECAT_APPLE_WEBHOOK_HMAC_SECRET;
  const config = runtime.readSandboxConfig(env, appleOnly ? 'revenuecat-webhook' : purpose);
  if (!config || (appleOnly && !config.revenueCatAppleAppId)) return async () => new Response(JSON.stringify({received:false, error:'DEVELOPMENT_WEBHOOK_UNAVAILABLE'}), {status:503, headers:{'content-type':'application/json','cache-control':'private, no-store'}});
  const clients = runtime.createProviderClients(config, fetchImpl);
  const store = runtime.createSupabaseMembershipStore({config, fetchImpl});
  const handler = purpose === 'stripe-webhook'
    ? runtime.createStripeCheckoutWebhookHandler({config, store, stripe:clients.stripe, revenueCatRequest:clients.revenueCatRequest, now})
    : runtime.createRevenueCatWebhookHandler({config, store, getRevenueCatSubscriber:clients.getRevenueCatSubscriber,
      resolveStripeProduct:runtime.createStripeRevenueCatProductResolver({config,store,stripe:clients.stripe}),
      allowedStore:appleOnly ? 'app_store' : undefined, now});
  return async request => { try {return await handler(request);} catch {return new Response('{"received":false}',{status:503,headers:{'content-type':'application/json','cache-control':'private, no-store'}});} };
}
