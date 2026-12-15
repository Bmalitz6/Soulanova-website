import {createTaiChiHandler} from './handler.mjs';
import assets from './approved-assets.json' with { type: 'json' };

Deno.serve(createTaiChiHandler({
  origin:Deno.env.get('SUPABASE_URL'),
  publishableKey:Deno.env.get('SUPABASE_ANON_KEY'),
  serviceKey:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  assets
}));
