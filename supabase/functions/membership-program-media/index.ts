import meditation from './catalog.json' with {type:'json'};
import chairYoga from './chair-yoga-catalog.json' with {type:'json'};
import {createProgramMediaHandler} from './handler.mjs';

Deno.serve(createProgramMediaHandler({
  origin:Deno.env.get('SUPABASE_URL'),
  publishableKey:Deno.env.get('SUPABASE_ANON_KEY'),
  serviceKey:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  meditation,chairYoga,
}));
