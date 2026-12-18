import {createNationalDeliveryHandler,developmentCatalogueStore} from './handler.mjs';

const origin=Deno.env.get('SUPABASE_URL');
const serviceRoleKey=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
Deno.serve(createNationalDeliveryHandler({
  origin,
  publisherToken:Deno.env.get('SOULGOLF_V2_PUBLISHER_TOKEN'),
  productionPublicKey:Deno.env.get('SOULGOLF_V2_PRODUCTION_PUBLISHABLE_KEY'),
  store:developmentCatalogueStore({origin,serviceRoleKey}),
}));
