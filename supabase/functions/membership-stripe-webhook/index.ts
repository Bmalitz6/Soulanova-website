import {createDevelopmentWebhook} from '../_shared/development-webhook.mjs';
Deno.serve(createDevelopmentWebhook('stripe-webhook', Deno.env.toObject()));
