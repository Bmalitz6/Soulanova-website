import runtime from './runtime.mjs';

const purposes = ['checkout', 'portal', 'stripe-webhook', 'revenuecat-webhook', 'apple-revenuecat-webhook'];

export function createProductionBillingHandler(purpose, environment, {fetchImpl = globalThis.fetch, now} = {}) {
  if (!purposes.includes(purpose)) throw Error('Unsupported billing purpose');
  // Bind to the actual Supabase project, even when deployment secrets are copied.
  const env = Object.fromEntries(Object.entries(environment)
    .filter(([name]) => name.startsWith('MEMBERSHIP_'))
    .map(([name, value]) => [name.slice('MEMBERSHIP_'.length), value]));
  env.SUPABASE_URL = environment.SUPABASE_URL;
  const appleOnly = purpose === 'apple-revenuecat-webhook';
  if (appleOnly) env.REVENUECAT_WEBHOOK_HMAC_SECRET = env.REVENUECAT_APPLE_WEBHOOK_HMAC_SECRET;
  const config = runtime.readProductionConfig(env, appleOnly ? 'revenuecat-webhook' : purpose);
  const unavailable = () => Response.json({error: {code:'PRODUCTION_BILLING_UNAVAILABLE'}}, {
    status:503, headers:{'cache-control':'private, no-store'}
  });
  if (!config || (appleOnly && !config.revenueCatAppleAppId)) return unavailable;

  const store = runtime.createSupabaseMembershipStore({config, fetchImpl});
  const clients = runtime.createProviderClients(config, fetchImpl);
  let handle;
  if (purpose === 'checkout' || purpose === 'portal') {
    handle = purpose === 'checkout'
      ? runtime.createCheckoutHandler({config, store, stripe:clients.stripe, getRevenueCatSubscriber:clients.getRevenueCatSubscriber, now})
      : runtime.createCustomerPortalHandler({config, store, stripe:clients.stripe});
    const allowedHeaders = {
      'access-control-allow-origin':config.appOrigin,
      'access-control-allow-methods':'GET, POST, OPTIONS',
      'access-control-allow-headers':'authorization, apikey, content-type',
      'cache-control':'private, no-store',
      'vary':'Origin'
    };
    return async request => {
      if (request.headers.get('origin') !== config.appOrigin) return new Response(null, {status:403});
      if (request.method === 'OPTIONS') return new Response(null, {status:204, headers:allowedHeaders});
      let response;
      try { response = await handle(request); } catch { response = unavailable(); }
      for (const [name, value] of Object.entries(allowedHeaders)) response.headers.set(name, value);
      return response;
    };
  }
  if (purpose === 'stripe-webhook') {
    handle = runtime.createStripeCheckoutWebhookHandler({config, store, stripe:clients.stripe, now});
  } else {
    const resolveStripeProduct = runtime.createStripeRevenueCatProductResolver({config, store, stripe:clients.stripe});
    handle = runtime.createRevenueCatWebhookHandler({
      config, store, getRevenueCatSubscriber:clients.getRevenueCatSubscriber, resolveStripeProduct,
      allowedStore:appleOnly ? 'app_store' : undefined, now
    });
  }
  return async request => {
    try { return await handle(request); } catch { return unavailable(); }
  };
}
