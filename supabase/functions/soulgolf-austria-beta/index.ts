import {austriaCatalogStore, createAustriaBetaHandler} from './handler.mjs';

const origin = Deno.env.get('SUPABASE_URL');
Deno.serve(createAustriaBetaHandler({
  origin,
  productionPublicKey: Deno.env.get('SOULGOLF_V2_PRODUCTION_PUBLISHABLE_KEY'),
  readCatalog: austriaCatalogStore({origin, serviceRoleKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}),
}));
