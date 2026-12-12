const PRODUCTION_SUPABASE_HOST = 'dscbavbnlubfmfhudqwy.supabase.co';

export function shouldCreateSupabaseClient(input: {
  isDevelopment: boolean;
  url: string | undefined;
  publishableKey: string | undefined;
}) {
  if (!input.url || !input.publishableKey) return false;
  try {
    const parsedUrl = new URL(input.url);
    const hostname = parsedUrl.hostname.toLowerCase();
    if (!input.isDevelopment) {
      if (parsedUrl.protocol !== 'https:') return false;
      if (hostname !== PRODUCTION_SUPABASE_HOST) return false;
    }
    return true;
  } catch {
    return false;
  }
}
