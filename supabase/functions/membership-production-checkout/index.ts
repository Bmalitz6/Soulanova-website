import {createProductionBillingHandler} from '../_shared/production-billing.mjs';
Deno.serve(createProductionBillingHandler('checkout', Deno.env.toObject()));
