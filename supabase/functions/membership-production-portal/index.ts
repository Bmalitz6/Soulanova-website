import {createProductionBillingHandler} from '../_shared/production-billing.mjs';
Deno.serve(createProductionBillingHandler('portal', Deno.env.toObject()));
