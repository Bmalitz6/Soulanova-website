import { createIgolfTrialHandler } from '../_shared/igolf-trial.ts';

Deno.serve(createIgolfTrialHandler(name => Deno.env.get(name)));
