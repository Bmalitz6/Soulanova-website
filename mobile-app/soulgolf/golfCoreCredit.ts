export const golfCoreAttribution = 'GolfCore';

export function validGolfCoreSourceURL(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 500) return false;
  try {
    const url = new URL(value);
    return url.origin === 'https://www.golfcore.org' && !url.username && !url.password &&
      url.pathname.startsWith('/courses/') && url.pathname.length > '/courses/'.length && !url.search && !url.hash;
  } catch {
    return false;
  }
}
