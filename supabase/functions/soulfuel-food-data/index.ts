import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { barcodeExactlyMatches, isOffProductSuccessStatus, normalizeBarcode, normalizeFdcFood, normalizeOffFoodProduct, preferFoodProduct, type BarcodeKind, type FoodDataProduct } from '../../../mobile-app/foodDataCore.ts';

const OFF_FIELDS = 'code,product_name,product_name_en,brands,serving_size,nutriments,ingredients_text,ingredients_text_en,nutriscore_grade,nova_group';
const OFF_PRODUCT_FIELDS = `${OFF_FIELDS},nutrition`;
const OFF_UA = 'Soulanova-FoodScore/2.0 (support@soulanova.com)';
const RATE_LUA = `local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]) end; return {n,redis.call('PTTL',KEYS[1])}`;

type Config = { offBase: string; offStaging: boolean; fdcKey: string | null; redisUrl: string; redisToken: string };
type ProviderResult<T> = { kind: 'ok'; value: T } | { kind: 'not_found' } | { kind: 'network_error' } | { kind: 'provider_error' } | { kind: 'rate_limited' } | { kind: 'not_configured' };

function response(status: number, body: Record<string, unknown>, headers: HeadersInit = {}, origin?: string) {
  const responseHeaders = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  if (origin) {
    responseHeaders.set('Access-Control-Allow-Origin', origin);
    responseHeaders.set('Access-Control-Allow-Headers', 'authorization, x-client-info, apikey, content-type');
    responseHeaders.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    responseHeaders.set('Vary', 'Origin');
  }
  new Headers(headers).forEach((value,key)=>responseHeaders.set(key,value));
  return new Response(JSON.stringify(body), { status, headers: responseHeaders });
}

function allowedOrigins(): Set<string> {
  const values = (Deno.env.get('FOOD_DATA_ALLOWED_ORIGINS') || '').split(',').map(value => value.trim()).filter(Boolean);
  if (!values.length) return new Set();
  const origins = values.map(value => {
    try { const parsed = new URL(value); return parsed.protocol === 'https:' && parsed.origin === value ? value : null; }
    catch { return null; }
  });
  return origins.some(value => value === null) ? new Set() : new Set(origins as string[]);
}

function configuration(): Config | null {
  const redisUrl = Deno.env.get('UPSTASH_REDIS_REST_URL') || '';
  const redisToken = Deno.env.get('UPSTASH_REDIS_REST_TOKEN') || '';
  const fdcKey = Deno.env.get('USDA_FDC_API_KEY') || '';
  // Require an explicit deployment target. Development should use OFF staging;
  // the production API is never selected implicitly by a local/development setup.
  const offBase = Deno.env.get('FOOD_DATA_OFF_API_BASE') || '';
  let parsed: URL;
  try { parsed = new URL(redisUrl); } catch { return null; }
  if (parsed.protocol !== 'https:' || parsed.pathname !== '/' || parsed.search || parsed.hash || !redisToken) return null;
  if (!['https://world.openfoodfacts.org','https://world.openfoodfacts.net'].includes(offBase) || !allowedOrigins().size) return null;
  return { offBase, offStaging: offBase.endsWith('.net'), fdcKey: fdcKey || null, redisUrl: parsed.origin, redisToken };
}

async function rateLimit(config: Config, provider: 'off-product' | 'off-search' | 'fdc', limit: number, windowMs: number): Promise<'allowed' | 'limited' | 'unavailable'> {
  try {
    const result = await fetch(config.redisUrl, {
      method: 'POST', headers: { Authorization: `Bearer ${config.redisToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(['EVAL', RATE_LUA, '1', `soulanova:food-data:${provider}:global`, String(windowMs)]),
      signal: AbortSignal.timeout(3000),
    });
    if (!result.ok) return 'unavailable';
    const data = await result.json();
    const count = Number(data?.result?.[0]);
    return Number.isFinite(count) ? count > limit ? 'limited' : 'allowed' : 'unavailable';
  } catch { return 'unavailable'; }
}

function isNetworkError(error: unknown): boolean {
  return error instanceof TypeError || (error instanceof DOMException && ['AbortError','TimeoutError'].includes(error.name));
}

function offHeaders(config: Config): HeadersInit {
  const headers: Record<string,string> = { 'User-Agent': OFF_UA, Accept: 'application/json' };
  if (config.offStaging) headers.Authorization = `Basic ${btoa('off:off')}`;
  return headers;
}

async function callOffBarcode(config: Config, code: string, barcode: NonNullable<ReturnType<typeof normalizeBarcode>>) : Promise<ProviderResult<FoodDataProduct>> {
  const limit = await rateLimit(config, 'off-product', 12, 60_000);
  if (limit === 'limited') return { kind: 'rate_limited' };
  if (limit === 'unavailable') return { kind: 'not_configured' };
  try {
    const url = `${config.offBase}/api/v3.6/product/${encodeURIComponent(code)}.json?fields=${encodeURIComponent(OFF_PRODUCT_FIELDS)}`;
    const result = await fetch(url, { headers: offHeaders(config), signal: AbortSignal.timeout(9000) });
    if (!result.ok) return result.status === 404 ? { kind: 'not_found' } : result.status === 429 ? { kind: 'rate_limited' } : { kind: 'provider_error' };
    const payload = await result.json();
    // V3.6 can return success_with_warnings while still providing a valid product.
    if (!payload?.product || !isOffProductSuccessStatus(payload.status)) return payload?.status === 'product_not_found' || payload?.status === 0 || payload?.status === '0' ? { kind: 'not_found' } : { kind: 'provider_error' };
    const product = normalizeOffFoodProduct(payload.product, barcode);
    return product ? { kind: 'ok', value: product } : { kind: 'not_found' };
  } catch (error) { return isNetworkError(error) ? { kind: 'network_error' } : { kind: 'provider_error' }; }
}

async function callFdc(config: Config, query: string, barcode: ReturnType<typeof normalizeBarcode> | null): Promise<ProviderResult<FoodDataProduct[]>> {
  if (!config.fdcKey) return { kind: 'not_configured' };
  const limit = await rateLimit(config, 'fdc', 900, 60 * 60_000);
  if (limit === 'limited') return { kind: 'rate_limited' };
  if (limit === 'unavailable') return { kind: 'not_configured' };
  try {
    const params = new URLSearchParams({ api_key: config.fdcKey });
    const body: Record<string, unknown> = { query, pageSize: 10 };
    if (barcode) body.dataType = ['Branded'];
    const result = await fetch(`https://api.nal.usda.gov/fdc/v1/foods/search?${params}`, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(9000) });
    if (!result.ok) return result.status === 429 ? { kind: 'rate_limited' } : { kind: 'provider_error' };
    const payload = await result.json();
    if (!Array.isArray(payload?.foods)) return { kind: 'provider_error' };
    const normalized = payload.foods
      .filter((food: Record<string, unknown>) => !barcode || barcodeExactlyMatches(barcode, String(food.gtinUpc ?? food.gtinUPC ?? food.upcCode ?? '')))
      .map((food: Record<string, unknown>) => normalizeFdcFood(food, barcode || undefined))
      .filter((food: unknown): food is FoodDataProduct => Boolean(food));
    return normalized.length ? { kind: 'ok', value: normalized } : { kind: 'not_found' };
  } catch (error) { return isNetworkError(error) ? { kind: 'network_error' } : { kind: 'provider_error' }; }
}

async function callOffSearch(config: Config, query: string): Promise<ProviderResult<FoodDataProduct[]>> {
  const limit = await rateLimit(config, 'off-search', 8, 60_000);
  if (limit === 'limited') return { kind: 'rate_limited' };
  if (limit === 'unavailable') return { kind: 'not_configured' };
  try {
    // OFF v3 has no plain-text search yet. Its documented legacy full-text endpoint
    // remains available; search is explicit-submit only, never type-ahead.
    const params = new URLSearchParams({ search_terms: query, search_simple: '1', action: 'process', json: '1', page_size: '8', fields: OFF_FIELDS });
    const result = await fetch(`${config.offBase}/cgi/search.pl?${params}`, { headers: offHeaders(config), signal: AbortSignal.timeout(9000) });
    if (!result.ok) return result.status === 429 ? { kind: 'rate_limited' } : { kind: 'provider_error' };
    const payload = await result.json();
    if (!Array.isArray(payload?.products)) return { kind: 'provider_error' };
    const products = payload.products.map((product: Record<string, unknown>) => normalizeOffFoodProduct(product)).filter((product: unknown): product is FoodDataProduct => Boolean(product));
    return products.length ? { kind: 'ok', value: products } : { kind: 'not_found' };
  } catch (error) { return isNetworkError(error) ? { kind: 'network_error' } : { kind: 'provider_error' }; }
}

function errorBody(results: ProviderResult<unknown>[]) {
  if (results.some(result => result.kind === 'rate_limited')) return { status: 'rate_limited' };
  if (results.some(result => result.kind === 'not_configured')) return { status: 'not_configured' };
  if (results.some(result => result.kind === 'network_error') && results.every(result => result.kind === 'network_error' || result.kind === 'not_found')) return { status: 'network_error' };
  return { status: 'provider_error' };
}

function providerStatus<T>(result: ProviderResult<T>) {
  return result.kind === 'ok' ? 'ok' : result.kind;
}

Deno.serve(async request => {
  const origin = request.headers.get('Origin');
  const origins = allowedOrigins();
  const config = configuration();
  if (request.method === 'OPTIONS') {
    if (!origin || !origins.has(origin)) return response(403, { status: 'forbidden' });
    return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' } });
  }
  if (request.method !== 'POST') return response(405, { status: 'method_not_allowed' }, {}, origin && origins.has(origin) ? origin : undefined);
  if (origin && !origins.has(origin)) return response(403, { status: 'forbidden' });
  if (!config) return response(503, { status: 'not_configured' }, {}, origin || undefined);
  const respond = (status: number, body: Record<string, unknown>) => response(status, body, {}, origin || undefined);

  const authorization = request.headers.get('Authorization') || '';
  const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);
  if (!tokenMatch) return respond(401, { status: 'unauthenticated' });
  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
  if (!supabaseUrl || !anonKey) return respond(503, { status: 'not_configured' });
  const authClient = createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${tokenMatch[1]}` } } });
  const { data: userData, error: authError } = await authClient.auth.getUser(tokenMatch[1]);
  if (authError || !userData.user || userData.user.is_anonymous) return respond(401, { status: 'unauthenticated' });

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return respond(400, { status: 'invalid_request' }); }
  if (body.action === 'barcode') {
    const kind = ['ean_8','ean_13','upc_a','upc_e','gtin_14'].includes(String(body.kind)) ? body.kind as BarcodeKind : undefined;
    const barcode = typeof body.barcode === 'string' ? normalizeBarcode(body.barcode, kind) : null;
    if (!barcode) return respond(400, { status: 'invalid_barcode' });
    const query = barcode.kind === 'upc_e' ? barcode.providerCandidates.find(value => value.length === 12) || barcode.entered : barcode.entered;
    let [off, fdc] = await Promise.all([callOffBarcode(config, query, barcode), callFdc(config, query, barcode)]);
    // iOS can report a UPC-A as zero-prefixed EAN-13. Databases may index
    // the same GTIN under either spelling. Retry one equivalent spelling.
    const alternate = barcode.providerCandidates.find(code => code !== query && (code.length === 12 || code.length === 13));
    if (alternate && off.kind !== 'ok' && fdc.kind !== 'ok') {
      [off, fdc] = await Promise.all([
        off.kind === 'not_found' ? callOffBarcode(config, alternate, barcode) : off,
        fdc.kind === 'not_found' ? callFdc(config, alternate, barcode) : fdc,
      ]);
    }
    const exactProducts: FoodDataProduct[] = [];
    if (off.kind === 'ok') exactProducts.push(off.value);
    if (fdc.kind === 'ok') exactProducts.push(...fdc.value);
    const preferred = preferFoodProduct(exactProducts);
    const sources = { openFoodFacts: providerStatus(off), usdaFoodDataCentral: providerStatus(fdc) };
    if (preferred) return respond(200, { status: 'found', product: preferred, providerStatus: sources });
    if (off.kind === 'not_found' && fdc.kind === 'not_found') return respond(200, { status: 'not_found', providerStatus: sources });
    return respond(503, { ...errorBody([off, fdc]), providerStatus: sources });
  }
  if (body.action === 'search') {
    const query = typeof body.query === 'string' ? body.query.trim() : '';
    if (query.length < 2 || query.length > 80) return respond(400, { status: 'invalid_request' });
    const [off, fdc] = await Promise.all([callOffSearch(config, query), callFdc(config, query, null)]);
    const products = [
      ...(off.kind === 'ok' ? off.value : []),
      ...(fdc.kind === 'ok' ? fdc.value : []),
    ].slice(0, 12);
    const sources = { openFoodFacts: providerStatus(off), usdaFoodDataCentral: providerStatus(fdc) };
    if (products.length) return respond(200, { status: 'found', products, sources: [...new Set(products.map(product => product.provider))], providerStatus: sources, partial: [off, fdc].some(result => !['ok','not_found'].includes(result.kind)) });
    if (off.kind === 'not_found' && fdc.kind === 'not_found') return respond(200, { status: 'not_found', products: [], sources: [], providerStatus: sources });
    return respond(503, { ...errorBody([off, fdc]), providerStatus: sources });
  }
  return respond(400, { status: 'invalid_request' });
});
