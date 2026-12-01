import type { Coordinate, Course } from '../domain/types.ts';
import { distanceMeters, validCoordinate } from '../domain/golf.ts';
export type ZipLocation = { zip: string; city: string; state: string; location: Coordinate; source: string };
export interface ZipProvider { lookup(zip: string, signal?: AbortSignal): Promise<ZipLocation> }
export const validZip = (zip: string) => /^\d{5}$/.test(zip.trim());
export function parseZip(raw: unknown, zip: string): ZipLocation {
  if (!raw || typeof raw !== 'object') throw new Error('ZIP provider returned an unsupported response.');
  const r = raw as Record<string, unknown>;
  if (r['country abbreviation'] !== 'US' || r['post code'] !== zip || !Array.isArray(r.places) || !r.places.length) throw new Error('No US location was found for this ZIP code.');
  const places = r.places as Record<string, unknown>[];
  // Use a provider-supplied place centroid. Do not average locations or invent a coordinate for missing ZIPs.
  for (const p of places) {
    if (!p || typeof p !== 'object' || !['latitude', 'longitude'].every(k => (typeof p[k] === 'string' && String(p[k]).trim() !== '') || typeof p[k] === 'number')) continue;
    const location = { latitude: Number(p.latitude), longitude: Number(p.longitude) };
    if (!validCoordinate(location) || typeof p['place name'] !== 'string' || typeof p['state abbreviation'] !== 'string') continue;
    return { zip, city: p['place name'], state: p['state abbreviation'], location, source: 'Zippopotam.us / GeoNames · ODbL / CC BY' };
  }
  throw new Error('This ZIP has no valid geographic coordinates. Try Find Near Me or another ZIP.');
}
export class ZippopotamusProvider implements ZipProvider {
  private fetcher: typeof fetch;
  private retryAt = 0;
  constructor(fetcher: typeof fetch = fetch) { this.fetcher = fetcher; }
  async lookup(value: string, signal?: AbortSignal): Promise<ZipLocation> {
    const zip = value.trim();
    if (!validZip(zip)) throw new Error('Enter a five-digit US ZIP code, including any leading zero.');
    if (Date.now() < this.retryAt) throw new Error('ZIP lookup is rate limited. Wait a minute and try again, or use Find Near Me.');
    const controller = new AbortController(), abort = () => controller.abort();
    if (signal?.aborted) controller.abort();
    signal?.addEventListener('abort', abort);
    const timer = setTimeout(abort, 10000);
    try {
      const response = await this.fetcher(`https://api.zippopotam.us/us/${zip}`, { cache:'no-store', signal: controller.signal, headers: { Accept: 'application/json' } });
      if (response.status === 404) throw new Error('ZIP code not found. Check all five digits or use Find Near Me.');
      if (response.status === 429) {
        const retry = response.headers.get('retry-after');
        const ms = retry && /^\d+$/.test(retry) ? Number(retry) * 1000 : retry ? Date.parse(retry) - Date.now() : 60000;
        this.retryAt = Date.now() + Math.max(1000, Number.isFinite(ms) ? ms : 60000);
        throw new Error('ZIP lookup is rate limited. Please wait and retry.');
      }
      if (!response.ok) throw new Error(`ZIP lookup is unavailable (HTTP ${response.status}). Try Find Near Me.`);
      let raw: unknown;
      try { raw = await response.json(); } catch { throw new Error('ZIP provider returned unreadable data. Try again later.'); }
      return parseZip(raw, zip);
    } catch (e) {
      if (controller.signal.aborted) throw new Error(signal?.aborted ? 'ZIP lookup cancelled.' : 'ZIP lookup timed out. Try again or use Find Near Me.');
      if (e instanceof TypeError) throw new Error('Cannot reach ZIP lookup. Check internet access or use Find Near Me.');
      throw e;
    } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
  }
}
export function coursesByDistance(courses: Course[], origin?: Coordinate): Course[] {
  if (!origin || !validCoordinate(origin)) return courses;
  return [...courses].sort((a, b) => {
    const da = a.location && validCoordinate(a.location) ? distanceMeters(origin, a.location) : Infinity;
    const db = b.location && validCoordinate(b.location) ? distanceMeters(origin, b.location) : Infinity;
    return da === db ? a.name.localeCompare(b.name) : da - db;
  });
}
export function courseMiles(course: Course, origin?: Coordinate): number | null {
  return origin && validCoordinate(origin) && course.location && validCoordinate(course.location) ? distanceMeters(origin, course.location) / 1609.344 : null;
}

export function coursesWithinRadius(courses: Course[], origin: Coordinate | undefined, radiusMiles: 5 | 10 | 25 | 50): Course[] {
  if (![5, 10, 25, 50].includes(radiusMiles)) throw new Error('Nearby radius must be 5, 10, 25 or 50 miles.');
  return courses.filter(course => {
    const miles=courseMiles(course,origin);
    // A directory row without verified coordinates remains visible and unconfirmed.
    return miles===null||miles<=radiusMiles;
  });
}
