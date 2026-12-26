import {createGolfCoreBetaHandler, golfCoreBetaStore} from './handler.mjs';

const origin = Deno.env.get('SUPABASE_URL');
Deno.serve(createGolfCoreBetaHandler({
  origin,
  productionPublicKey: Deno.env.get('SOULGOLF_V2_PRODUCTION_PUBLISHABLE_KEY'),
  readCard: golfCoreBetaStore({origin, serviceRoleKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}),
}));
