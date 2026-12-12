import {createDevelopmentWebhook} from '../_shared/development-webhook.mjs';
Deno.serve(createDevelopmentWebhook('revenuecat-webhook', Deno.env.toObject()));
