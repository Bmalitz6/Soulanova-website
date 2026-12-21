import {createDevelopmentWebhook} from '../_shared/development-webhook.mjs';
Deno.serve(createDevelopmentWebhook('apple-revenuecat-webhook', Deno.env.toObject()));
