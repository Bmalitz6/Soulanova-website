const packageName = 'com.soulanova.wellness';
const appleId = 6834852162;
const appleListing = `https://apps.apple.com/us/app/id${appleId}`;
const playListing = `https://play.google.com/store/apps/details?id=${packageName}&hl=en_US&gl=US`;

function readStore(url, redirect = 'error') {
  return fetch(url, {
    headers: { 'accept-language': 'en-US,en;q=0.9' },
    redirect,
    signal: AbortSignal.timeout(4500)
  });
}

async function appStoreAvailable() {
  const result = await readStore(`https://itunes.apple.com/lookup?id=${appleId}&country=us`);
  if (!result.ok) return false;
  const { results } = await result.json();
  if (!Array.isArray(results)) return false;

  const app = results.find(item => item.trackId === appleId && item.bundleId === packageName && item.kind === 'software');
  if (!app || !Number.isFinite(Date.parse(app.releaseDate)) || Date.parse(app.releaseDate) > Date.now()) return false;

  const page = await readStore(appleListing, 'follow');
  if (!page.ok) return false;
  const url = new URL(page.url);
  return url.origin === 'https://apps.apple.com' && url.pathname.split('/').filter(Boolean).at(-1) === `id${appleId}`;
}

async function googlePlayAvailable() {
  const result = await readStore(playListing);
  if (!result.ok) return false;
  const html = await result.text();
  const canonical = html.match(/<link\b[^>]*\brel=["']canonical["'][^>]*\bhref=["']([^"']+)["'][^>]*>/i)?.[1];
  if (!canonical) return false;

  const url = new URL(canonical.replace(/&amp;/g, '&'));
  return url.origin === 'https://play.google.com'
    && url.pathname === '/store/apps/details'
    && url.searchParams.get('id') === packageName
    && /<button\b[^>]*\baria-label=["']Install["'][^>]*>/i.test(html);
}

module.exports = async function storeDownloads(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.status(405).end();
    return;
  }

  const [apple, google] = await Promise.allSettled([appStoreAvailable(), googlePlayAvailable()]);
  res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=30, stale-while-revalidate=30');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.status(200).json({
    appStore: apple.status === 'fulfilled' && apple.value,
    googlePlay: google.status === 'fulfilled' && google.value
  });
};
