import {createProductionBillingHandler} from '../_shared/production-billing.mjs';
Deno.serve(createProductionBillingHandler('stripe-webhook', Deno.env.toObject()));
