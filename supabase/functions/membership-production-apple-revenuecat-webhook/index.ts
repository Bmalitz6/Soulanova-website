import {createProductionBillingHandler} from '../_shared/production-billing.mjs';
Deno.serve(createProductionBillingHandler('apple-revenuecat-webhook', Deno.env.toObject()));
