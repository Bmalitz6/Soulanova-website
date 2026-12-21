import {createProductionBillingHandler} from '../_shared/production-billing.mjs';
Deno.serve(createProductionBillingHandler('revenuecat-webhook', Deno.env.toObject()));
