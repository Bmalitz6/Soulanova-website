import { createIgolfTrialHandler, normalizeIgolfPreview } from '../functions/_shared/igolf-trial.ts';

const trial = { id: 'courseTEST01', club: 'Sample Golf Club', name: 'East', holes: 9 } as const;
const status = 1;
const tee = { Status: status, courseNumHoles: 9, teesList: [
  { teeName: 'White', gender: 'men', ydsHole: Array(9).fill(330) },
  { teeName: 'Red', gender: 'wmn', ydsHole: Array(9).fill(280) },
] };
const facts = (par: number) => ({ parHole: Array(9).fill(par), hcpHole: Array.from({ length: 9 }, (_, n) => n + 1) });
const scorecard = { Status: status, id_course: trial.id, menScorecardList: [facts(4)], wmnScorecardList: [facts(5)] };
const shape = (Points: string) => ({ Shapes: { Shape: [{ Points }] } });
const fakeMap = (HoleNumber: number) => ({ HoleNumber,
  Teeboxcenter: shape('-74.40 40.49'), Greencenter: shape('-74.39 40.50'),
  Green: shape('-74.391 40.50,-74.39 40.501,-74.389 40.50'),
});
const vectors = { Status: status, id_course: trial.id, vectorGPSObject: {
  HoleCount: 9, Holes: { Hole: Array.from({ length: 9 }, (_, n) => fakeMap(n + 1)) },
} };
function assert(condition: unknown, message: string) {
  if (!condition) throw Error(message);
}
function fakeEnv(name: string) {
  return ({
    SUPABASE_URL: 'https://rhkaerduobytsmezllpe.supabase.co', SUPABASE_ANON_KEY: 'anon',
    IGOLF_TRIAL_OWNER_EMAIL: 'owner@example.test', IGOLF_TRIAL_EXPIRES: '2099-01-01T00:00:00Z',
    IGOLF_TRIAL_LAYOUTS: JSON.stringify([trial]), IGOLF_TRIAL_API_KEY: 'trial-test-key1',
    IGOLF_TRIAL_SECRET_KEY: 'test'.repeat(7) + '12', UPSTASH_REDIS_REST_URL: 'https://redis.test',
    UPSTASH_REDIS_REST_TOKEN: 'trial-budget',
  } as Record<string, string>)[name];
}
const send = (handler: (req: Request) => Promise<Response>, body: unknown) => handler(new Request('https://app.test', {
  method: 'POST', headers: { Authorization: 'Bearer synthetic', 'Content-Type': 'application/json' }, body: JSON.stringify(body),
}));

Deno.test('a layout retains gendered scorecard facts and refuses duplicate or foreign mapped data', () => {
  const value = normalizeIgolfPreview(trial, tee, scorecard, vectors);
  assert(value.maps.length === 9, 'Expected a map for each hole');
  assert(value.tees[0].holes[0].par === 4 && value.tees[1].holes[0].par === 5, 'Tees must use their published group');
  for (const input of [{ ...vectors, id_course: 'otherTEST001' },
    { ...vectors, vectorGPSObject: { HoleCount: 9, Holes: { Hole: [fakeMap(1), fakeMap(1)] } } }]) {
    let rejected = false;
    try { normalizeIgolfPreview(trial, tee, scorecard, input); } catch { rejected = true; }
    assert(rejected, 'Invalid association must fail');
  }
});

Deno.test('nonowners, unlisted IDs, and a closed budget never use the paid trial API', async () => {
  for (const [email, id, want, expectedCalls] of [
    ['someone@example.test', trial.id, 403, 1], ['owner@example.test', 'otherTEST001', 400, 1],
    ['owner@example.test', trial.id, 429, 2],
  ] as const) {
    let calls = 0;
    const handle = createIgolfTrialHandler(fakeEnv, ((input: string) => {
      calls++;
      const host = new URL(input).hostname;
      if (host.endsWith('.supabase.co')) return Promise.resolve(Response.json({ id: 'member', email, email_confirmed_at: '2026-12-01' }));
      if (host === 'redis.test') return Promise.resolve(Response.json({ result: 0 }));
      throw Error('Provider requests are forbidden');
    }) as typeof fetch);
    assert((await send(handle, { action: 'layout', id })).status === want, 'Unexpected status');
    assert(calls === expectedCalls, 'Unexpected outbound call');
  }
});
