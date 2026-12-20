import assets from './assets.json' with {type:'json'};
import {createAirPlayMediaHandler,makePrivateSigner} from './handler.mjs';

const origin=Deno.env.get('SUPABASE_URL');
Deno.serve(createAirPlayMediaHandler({
 origin,
 productionPublicKey:Deno.env.get('SOULGOLF_V2_PRODUCTION_PUBLISHABLE_KEY'),
 assets,
 sign:makePrivateSigner({origin,serviceRoleKey:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}),
}));
