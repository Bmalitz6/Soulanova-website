import {supabase, supabaseProjectUrl} from '../supabase';
import {OpenGolfProvider} from './canonical/src/data/openGolf';

const upstream = 'https://api.opengolfapi.org';
const productionProject = 'https://dscbavbnlubfmfhudqwy.supabase.co';

const memberOpenGolfFetch: typeof fetch = async (input, init) => {
  if (!supabase || supabaseProjectUrl !== productionProject ||
      typeof input !== 'string' || !input.startsWith(upstream + '/')) return fetch(input, init);

  const session = await supabase.auth.getSession();
  if (!session.data.session?.access_token || session.error || init?.signal?.aborted) return fetch(input, init);

  const {data, error} = await supabase.functions.invoke('soulgolf-open-golf', {
    body: {path: input.slice(upstream.length)},
    signal: init?.signal ?? undefined,
  });
  if (!error) return new Response(JSON.stringify(data), {headers: {'Content-Type': 'application/json'}});
  const response = error.context;
  if (response?.status === 404 || response?.status === 503) {
    const body = await response.clone().json().catch(() => null);
    if (body?.code === 'NOT_FOUND' || body?.error === 'OPEN_GOLF_KEY_UNAVAILABLE') return fetch(input, init);
  }
  if (response instanceof Response) return response;
  throw error;
};

export const memberOpenGolf = new OpenGolfProvider(memberOpenGolfFetch);
